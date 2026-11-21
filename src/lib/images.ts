import { supabase } from '@/lib/supabase'

async function resize(file: File, maxSide: number, quality: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('แปลงรูปไม่สำเร็จ'))), 'image/jpeg', quality),
  )
}

export interface UploadedImage {
  file_path: string
  thumbnail_path: string
  size_bytes: number
  original_name: string
}

/**
 * Uploads a photo (resized to <=1600px) plus a 320px thumbnail to the private
 * `images` bucket and returns both storage paths for saving in `file_assets`.
 */
export async function uploadImageWithThumbnail(file: File, folder: string): Promise<UploadedImage> {
  const id = crypto.randomUUID()
  const [full, thumb] = await Promise.all([resize(file, 1600, 0.85), resize(file, 320, 0.75)])
  const file_path = `${folder}/${id}.jpg`
  const thumbnail_path = `${folder}/${id}_thumb.jpg`

  const up1 = await supabase.storage.from('images').upload(file_path, full, { contentType: 'image/jpeg' })
  if (up1.error) throw up1.error
  const up2 = await supabase.storage.from('images').upload(thumbnail_path, thumb, { contentType: 'image/jpeg' })
  if (up2.error) throw up2.error

  return { file_path, thumbnail_path, size_bytes: full.size, original_name: file.name }
}

export async function signedUrls(paths: string[], seconds = 3600): Promise<Record<string, string>> {
  if (paths.length === 0) return {}
  const { data } = await supabase.storage.from('images').createSignedUrls(paths, seconds)
  const map: Record<string, string> = {}
  for (const row of data ?? []) {
    if (row.path && row.signedUrl) map[row.path] = row.signedUrl
  }
  return map
}
