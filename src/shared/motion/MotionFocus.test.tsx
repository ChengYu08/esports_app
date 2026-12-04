import { useEffect, useState, type ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { MotionFocus } from "./MotionFocus";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const Input = "Input" as unknown as ElementType;

it("切换焦点与筛选过渡保留子组件和已输入内容", () => {
  const mounted = vi.fn();
  const unmounted = vi.fn();
  function Draft() {
    const [value, setValue] = useState("");
    useEffect(() => { mounted(); return unmounted; }, []);
    return <Input value={value} onChange={setValue} />;
  }
  let renderer: ReactTestRenderer;
  act(() => { renderer = create(<MotionFocus active transitionKey="a"><Draft /></MotionFocus>); });
  act(() => renderer.root.findByType(Input).props.onChange("保留偏好"));
  act(() => { renderer.update(<MotionFocus active={false} transitionKey="a"><Draft /></MotionFocus>); });
  act(() => { renderer.update(<MotionFocus active transitionKey="b"><Draft /></MotionFocus>); });
  expect(renderer!.root.findByType(Input).props.value).toBe("保留偏好");
  expect(mounted).toHaveBeenCalledOnce();
  expect(unmounted).not.toHaveBeenCalled();
  act(() => renderer.unmount());
});
