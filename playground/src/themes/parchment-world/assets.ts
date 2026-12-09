import { drawFallback } from './fallbackSprites'
import type { SpriteName } from './types'

export type SpriteKey = SpriteName | 'parchment'
export type SpriteImage = HTMLImageElement | HTMLCanvasElement

const URLS = import.meta.glob('../../../res/ParchmentWorld/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

export interface Sprites {
  get(name: SpriteKey): SpriteImage
  /** 由 agy 產生的真實圖片數量,其餘使用程序化 fallback. */
  loaded: number
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = url
  })
}

export async function loadSprites(): Promise<Sprites> {
  const images = new Map<string, SpriteImage>()
  await Promise.all(
    Object.entries(URLS).map(async ([path, url]) => {
      const name = path
        .split('/')
        .pop()!
        .replace(/\.png$/, '')
      const image = await loadImage(url)
      if (image) images.set(name, image)
    }),
  )
  const loaded = images.size
  return {
    loaded,
    get(name) {
      let image = images.get(name)
      if (!image) {
        image = drawFallback(name)
        images.set(name, image)
      }
      return image
    },
  }
}
