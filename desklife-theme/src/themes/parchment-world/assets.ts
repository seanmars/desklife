import { drawFallback } from './fallbackSprites'
import type { SpriteName } from './types'

export type SpriteKey = SpriteName | 'parchment'
export type SpriteImage = HTMLImageElement | HTMLCanvasElement

const URLS = import.meta.glob('../../../res/ParchmentWorld/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

/** 還沒有專屬圖片的素材,先借用風格相近的既有素材.圖片產生後會自動改用真圖. */
const ALIAS: Partial<Record<SpriteKey, SpriteKey>> = {
  settlers: 'caravan',
  guards: 'party',
  goat: 'sheep',
  camel: 'horse',
  icon_build: 'icon_treasure',
  lumber_camp: 'village',
  pasture: 'farm',
}

export interface Sprites {
  get(name: SpriteKey): SpriteImage
  /** 成功載入的圖片數量,載入失敗的素材使用 fallback 佔位圖. */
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
        const alias = ALIAS[name]
        image = (alias && images.get(alias)) ?? drawFallback(name)
        images.set(name, image)
      }
      return image
    },
  }
}
