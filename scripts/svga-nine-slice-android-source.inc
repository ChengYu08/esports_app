  // 已解析的气泡素材按地址缓存，预热与聊天展示可共用同一份解码结果。
  // 容量按同屏最多气泡数量放宽，避免被其他会话素材挤出后重复解析。
  private val bubbleVideos = android.util.LruCache<String, SVGAVideoEntity>(12)
  private val bubbleLoading = mutableMapOf<String, MutableList<(SVGAVideoEntity?) -> Unit>>()

  private fun bubbleCacheKey(source: String): String {
    if (source.startsWith("file://")) {
      val name = File(android.net.Uri.parse(source).path ?: "").name
      if (name.matches(Regex("[a-f0-9]{64}\\.svga"))) {
        return name.removeSuffix(".svga")
      }
      return source
    }
    if (source.startsWith("http://") || source.startsWith("https://")) {
      val digest = java.security.MessageDigest.getInstance("SHA-256")
      return digest.digest(source.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it.toInt() and 0xff) }
    }
    return source
  }

  @ReactProp(name = "source")
  override fun setSource(view: RNSvgaPlayer, source: String?) {
    val generation = ++view.sourceGeneration
    if (source == null) {
      view.setVideoItem(null)
      return
    }
    // 等待同一批属性设置完成，才能确定当前是否为聊天气泡。
    view.post {
      if (generation != view.sourceGeneration) {
        return@post
      }
      val context = view.context
      val cacheKey = if (view.nineSliceEnabled) bubbleCacheKey(source) else null
      val deliver: (SVGAVideoEntity?) -> Unit = { videoItem ->
        if (generation == view.sourceGeneration) {
          if (videoItem == null) {
            view.setVideoItem(null)
            val errorData = Arguments.createMap()
            errorData.putString("error", "Failed to load SVGA : $source")
            val surfaceId = UIManagerHelper.getSurfaceId(context)
            val dispatcher = UIManagerHelper.getEventDispatcherForReactTag(context as ThemedReactContext, view.id)
            dispatcher?.dispatchEvent(TopErrorEvent(surfaceId, view.id, errorData))
          } else {
            view.setVideoItem(videoItem)
            val loadedData = Arguments.createMap()
            val surfaceId = UIManagerHelper.getSurfaceId(context)
            val dispatcher = UIManagerHelper.getEventDispatcherForReactTag(context as ThemedReactContext, view.id)
            dispatcher?.dispatchEvent(TopLoadedEvent(surfaceId, view.id, loadedData))
            if (view.autoPlay) {
              view.startAnimationSafely()
            }
          }
        }
      }
      val cached = cacheKey?.let { bubbleVideos.get(it) }
      if (cached != null) {
        deliver(cached)
        return@post
      }
      if (cacheKey != null) {
        val waiting = bubbleLoading[cacheKey]
        if (waiting != null) {
          waiting.add(deliver)
          return@post
        }
        bubbleLoading[cacheKey] = mutableListOf(deliver)
      }
      val completion = object : SVGAParser.ParseCompletion {
        override fun onError() {
          if (cacheKey != null) {
            bubbleLoading.remove(cacheKey)?.forEach { it(null) }
          } else {
            deliver(null)
          }
        }

        override fun onComplete(videoItem: SVGAVideoEntity) {
          if (cacheKey != null) {
            bubbleVideos.put(cacheKey, videoItem)
            bubbleLoading.remove(cacheKey)?.forEach { it(videoItem) }
          } else {
            deliver(videoItem)
          }
        }
      }
      try {
        when {
          source.startsWith("http://") || source.startsWith("https://") -> SVGAParser(context).decodeFromURL(URL(source), completion)
          source.startsWith("file://") -> {
            val file = File(android.net.Uri.parse(source).path ?: "")
            if (file.isFile) {
              SVGAParser(context).decodeFromInputStream(FileInputStream(file), SVGACache.buildCacheKey(source), completion, true)
            } else {
              completion.onError()
            }
          }
          else -> SVGAParser(context).decodeFromAssets(source, completion)
        }
      } catch (_: Exception) {
        completion.onError()
      }
    }
  }

  override fun onDropViewInstance(view: RNSvgaPlayer) {
    view.sourceGeneration += 1
    super.onDropViewInstance(view)
  }

