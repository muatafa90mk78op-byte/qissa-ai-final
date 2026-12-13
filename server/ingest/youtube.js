// YouTube handling (spec §06): the Data API and oEmbed give metadata only — never
// media bytes. A YouTube link is therefore classified METADATA_ONLY and no
// processing job is created.
export async function fetchYouTubeMetadata(url) {
  const oembed = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`
  try {
    const res = await fetch(oembed, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) return {}
    const data = await res.json()
    return {
      title: typeof data.title === 'string' ? data.title : undefined,
      author: typeof data.author_name === 'string' ? data.author_name : undefined,
      thumbnail: typeof data.thumbnail_url === 'string' ? data.thumbnail_url : undefined,
    }
  } catch {
    return {}
  }
}
