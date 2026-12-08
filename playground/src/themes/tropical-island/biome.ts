export type Biome = 'seabed' | 'wetSand' | 'sand' | 'grass' | 'rainforest' | 'rock' | 'peak'

export function classifyBiome(height: number, slope: number, moisture: number): Biome {
  if (height < -0.2) return 'seabed'
  if (height < 0.55) return 'wetSand'
  if (height < 1.75 + moisture * 0.3) return 'sand'
  if (height > 31 + moisture * 2) return 'peak'
  if (slope > 0.5 || height > 25 + moisture * 3) return 'rock'
  if (height < 4.5 + moisture * 1.5) return 'grass'
  return 'rainforest'
}
