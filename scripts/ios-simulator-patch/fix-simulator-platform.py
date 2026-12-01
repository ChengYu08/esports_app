#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""阿里人脸 SDK 模拟器兼容补丁。

背景：modules/ali-face-verify/ios/Vendor/ 下的 10 个 framework 是阿里云金融级
实人认证 SDK 的静态库（fat 归档，内含 fat 对象的双层结构），每个 Mach-O 对象
带着 LC_VERSION_MIN_IPHONEOS / platform=2(iOS) 的真机平台标记。模拟器链接器
严格校验平台标记导致链接失败。官方所有版本均不提供模拟器切片（安全产品定位）。

原理：arm64 对象的指令集与 arm64-simulator 完全相同，仅平台声明不同。
本脚本逐对象做二进制改写：
  1) 删除 16 字节的 LC_VERSION_MIN_IPHONEOS 命令（同步修正 ncmds/sizeofcmds
     及 section/symtab/dysymtab 所有文件偏移字段 -16）
  2) LC_BUILD_VERSION 的 platform 字段 2(iOS) 原地改写为 7(iOS-Simulator)

用法（会原地修改 Vendor 二进制，git 可随时 restore 还原）：
  python3 fix-simulator-platform.py

注意：
  - 只影响模拟器链接；真机构建前建议 git restore Vendor 还原原始二进制
    （改写后的 arm64 代码与真机指令集相同，真机亦可正常使用，但还原更稳妥）
  - 模拟器上人脸认证功能本身不可用（无摄像头活体检测），其余功能不受影响
"""
import struct
import subprocess
import sys
import tempfile
import os

MH_MAGIC_64 = 0xFEEDFACF
LC_SEGMENT_64 = 0x19
LC_SYMTAB = 0x2
LC_DYSYMTAB = 0xB
LC_DATA_IN_CODE = 0x29
LC_VERSION_MIN_IPHONEOS = 0x25
LC_BUILD_VERSION = 0x32  # 注意不是 0x33
PLATFORM_IOS = 2
PLATFORM_IOS_SIMULATOR = 7
SEGMENT_HEADER_SIZE = 72   # segment_command_64 头大小
SECTION_SIZE = 80          # section_64 大小；offset 在 +48，reloff 在 +56


def fix_object_bytes(data):
    """修补单个单架构 Mach-O 对象字节，返回 (bytes, 状态)。"""
    data = bytearray(data)
    if struct.unpack_from("<I", data, 0)[0] != MH_MAGIC_64:
        return bytes(data), "skip(非64位对象)"
    ncmds, sizeofcmds = struct.unpack_from("<II", data, 16)
    pos = 32
    remove_off = None
    cmds_end = pos + sizeofcmds
    p = pos
    for _ in range(ncmds):
        cmd, cmdsize = struct.unpack_from("<II", data, p)
        if cmdsize <= 0:
            return bytes(data), "skip(非法命令)"
        if cmd == LC_VERSION_MIN_IPHONEOS:
            remove_off = p
        elif cmd == LC_BUILD_VERSION:
            (platform,) = struct.unpack_from("<I", data, p + 8)
            if platform == PLATFORM_IOS:
                struct.pack_into("<I", data, p + 8, PLATFORM_IOS_SIMULATOR)
        p += cmdsize
    if remove_off is None:
        return bytes(data), "skip(无版本命令)"
    # 删除 16 字节命令：头部计数减一，其后数据整体前移
    struct.pack_into("<II", data, 16, ncmds - 1, sizeofcmds - 16)
    del data[remove_off : remove_off + 16]
    shift_base = cmds_end - 16
    p = pos
    for _ in range(ncmds - 1):
        cmd, cmdsize = struct.unpack_from("<II", data, p)
        if cmd == LC_SEGMENT_64:
            (seg_fileoff,) = struct.unpack_from("<Q", data, p + 40)
            if seg_fileoff >= shift_base:
                struct.pack_into("<Q", data, p + 40, seg_fileoff - 16)
            nsects = struct.unpack_from("<I", data, p + 64)[0]
            for i in range(nsects):
                so = p + SEGMENT_HEADER_SIZE + i * SECTION_SIZE
                for field_off in (so + 48, so + 56):
                    (off,) = struct.unpack_from("<I", data, field_off)
                    if off >= shift_base:
                        struct.pack_into("<I", data, field_off, off - 16)
        elif cmd == LC_SYMTAB:
            for field_off in (p + 8, p + 16):
                (off,) = struct.unpack_from("<I", data, field_off)
                if off >= shift_base:
                    struct.pack_into("<I", data, field_off, off - 16)
        elif cmd == LC_DYSYMTAB:
            for field_off in (p + 32, p + 40, p + 48, p + 56, p + 64, p + 72):
                (off,) = struct.unpack_from("<I", data, field_off)
                if off >= shift_base:
                    struct.pack_into("<I", data, field_off, off - 16)
        elif cmd == LC_DATA_IN_CODE:
            (off,) = struct.unpack_from("<I", data, p + 8)
            if off >= shift_base:
                struct.pack_into("<I", data, p + 8, off - 16)
        p += cmdsize
    return bytes(data), "patched"


def fix_member_bytes(data):
    """修补归档成员：fat 对象先拆架构分别修补再合成，单架构直接修补。"""
    magic = struct.unpack(">I", data[:4])[0]
    if magic not in (0xCAFEBABE, 0xBEBAFECA):
        fixed, _ = fix_object_bytes(data)
        return fixed
    tmpd = tempfile.mkdtemp()
    f64 = os.path.join(tmpd, "a")
    fx = os.path.join(tmpd, "x")
    fat = os.path.join(tmpd, "fat")
    with open(fat, "wb") as f:
        f.write(data)
    r1 = subprocess.run(["lipo", "-thin", "arm64", fat, "-output", f64], capture_output=True)
    r2 = subprocess.run(["lipo", "-thin", "x86_64", fat, "-output", fx], capture_output=True)
    if r1.returncode == 0:
        fixed, _ = fix_object_bytes(open(f64, "rb").read())
        open(f64, "wb").write(fixed)
    if r2.returncode == 0:
        fixed, _ = fix_object_bytes(open(fx, "rb").read())
        open(fx, "wb").write(fixed)
    if r1.returncode == 0 and r2.returncode == 0:
        subprocess.run(["lipo", "-create", f64, fx, "-output", fat], check=True)
    elif r1.returncode == 0:
        os.replace(f64, fat)
    elif r2.returncode == 0:
        os.replace(fx, fat)
    with open(fat, "rb") as f:
        return f.read()


def fix_archive(archive_path):
    """修补单架构归档：解包全部成员 → 逐成员修补 → 重打包 + ranlib。"""
    tmpd = tempfile.mkdtemp()
    objs = os.path.join(tmpd, "objs")
    os.makedirs(objs)
    subprocess.run(["ar", "x", os.path.abspath(archive_path)], cwd=objs, check=True)
    for o in os.listdir(objs):
        op = os.path.join(objs, o)
        fixed, _ = fix_member_bytes(open(op, "rb").read())
        open(op, "wb").write(fixed)
    new_archive = os.path.join(tmpd, "out.a")
    subprocess.run(["ar", "qc", new_archive] + sorted(os.listdir(objs)), cwd=objs, check=True)
    subprocess.run(["ranlib", new_archive], check=True)
    os.replace(new_archive, archive_path)


def fix_framework(framework_bin):
    """修补 fat 归档框架：拆架构 → 逐架构修补 → 合成回 fat。"""
    tmpd = tempfile.mkdtemp()
    a = os.path.join(tmpd, "a.a")
    x = os.path.join(tmpd, "x.a")
    r1 = subprocess.run(["lipo", "-thin", "arm64", framework_bin, "-output", a], capture_output=True)
    r2 = subprocess.run(["lipo", "-thin", "x86_64", framework_bin, "-output", x], capture_output=True)
    if r1.returncode == 0:
        fix_archive(a)
    if r2.returncode == 0:
        fix_archive(x)
    if r1.returncode == 0 and r2.returncode == 0:
        subprocess.run(["lipo", "-create", a, x, "-output", framework_bin], check=True)
    elif r1.returncode == 0:
        os.replace(a, framework_bin)
    elif r2.returncode == 0:
        os.replace(x, framework_bin)


if __name__ == "__main__":
    vendor_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "modules", "ali-face-verify", "ios", "Vendor")
    frameworks = sorted(
        os.path.join(vendor_dir, d, d)
        for d in os.listdir(vendor_dir)
        if d.endswith(".framework")
    )
    if not frameworks:
        print("未找到 Vendor framework，请确认在 modules/ali-face-verify/ios/ 下运行")
        sys.exit(1)
    for fw in frameworks:
        fix_framework(fw)
        print(f"已修补: {os.path.basename(os.path.dirname(fw))}")
    print("全部完成。真机构建前建议 git restore Vendor/ 还原原始二进制。")
