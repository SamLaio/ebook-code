
function is_text(name: string) {
    name = name.toLowerCase()

    return name.endsWith('.html') 
        || name.endsWith('.xhtml')
        || name.endsWith('.css')
        || name.endsWith('.opf')
        || name.endsWith('.ncx')
        || name.endsWith('.xml') 
        || name.endsWith('.htm')
        || name.endsWith('.txt')
        || name.endsWith('.json')
        || name.endsWith('.js')
      
}

function is_image(name: string) {
    name = name.toLowerCase()

    return name.endsWith('.png') 
        || name.endsWith('.jpg') 
        || name.endsWith('.jpeg') 
        || name.endsWith('.gif') 
        || name.endsWith('.svg')
        || name.endsWith('.ico')
        || name.endsWith('.webp')
        || name.endsWith('.avif')
        || name.endsWith('.tif')
        || name.endsWith('.tiff')
        || name.endsWith('.bmp')
}

function is_font(name: string) {
    name = name.toLowerCase()

    return name.endsWith('.ttf')
        || name.endsWith('.otf')
        || name.endsWith('.woff')
        || name.endsWith('.woff2')
}

function is_html(name: string) {
    name = name.toLowerCase()

    return name.endsWith('.xhtml')
        || name.endsWith('.html')
        || name.endsWith('.htm')
}

function is_audio(name: string) {
    name = name.toLowerCase()

    return name.endsWith('.mp3')
        || name.endsWith('.wav')
        || name.endsWith('.ogg')
        || name.endsWith('.m4a')
        || name.endsWith('.opus')
        || name.endsWith('.aac')
        || name.endsWith('.flac')
}

function is_video(name: string) {
    name = name.toLowerCase()

    return name.endsWith('.mp4')
        || name.endsWith('.mkv')
        || name.endsWith('.webm')
        || name.endsWith('.m4v')
        || name.endsWith('.ogv')
        || name.endsWith('.mov')
        || name.endsWith('.avi')
}

function is_style(name: string) {
    name = name.toLowerCase()

    return name.endsWith('.css')
}

function is_scripts(name: string) {
    name = name.toLowerCase()

    return name.endsWith('.js')
}

export{
    is_text,
    is_image,
    is_style,
    is_font,
    is_html,
    is_audio,
    is_video,
    is_scripts,
}
