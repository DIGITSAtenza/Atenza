export async function preparePhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw Error('Choose a JPEG, PNG or WebP image.')
  }
  if (file.size > 2.5 * 1024 * 1024) { throw Error('Choose a photo of 2.5 MB or less.') }
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode().catch(() => { throw Error('Cannot read this image. Choose another photo.') })
    const { naturalWidth: width, naturalHeight: height } = image
    if (!width || !height || width * height > 40_000_000) {
      throw Error('Choose a valid image up to 40 megapixels.')
    }
    const scale = Math.min(1, 384 / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) { throw Error('Photo preview unavailable. Try a different browser.') }
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.82)
  } finally {
    URL.revokeObjectURL(url)
  }
}
