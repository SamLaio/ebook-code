const DISPLAY = {
    NONE: 0,
    CODE: 1,
    IMAGE: 2,
    METADATA: 3,
    AUDIO: 4,
}

const NOT_SUPPORTED_THEMES = [
    'github-dark-default', 
    'github-dark-dimmed',
    'github-dark-high-contrast',
    'vesper',
]

const TREE = {
    HTML: 0,
    STYLE: 1,
    IMAGE: 2,
    FONT: 3,
    JS: 4,
    AUDIO: 5,
    VIDEO: 6,
    OTHER: 7,
}

const SAVE_DELAY = 800

const SSV = {
    'cover': '封面',
    'titlepage': '標題頁',
    'toc': '目錄',
    'copyright-page': '版權頁',
    'contributors': '貢獻者',
    'dedication': '致謝（作者）',
    'acknowledgments': '致謝（機構）',
    'foreword': '序言',
    'preface': '前言',
    'chapter': '章節',
    'part': '分章',
    'bodymatter': '正文',
    'appendix': '附錄',
    'afterword': '後記',
    'colophon': '作者簽名',
    'glossary': '詞彙表',
    'biblioentry': '參考文獻',
    'bibliography': '參考書目',
    'index': '索引',
    'loi': '插圖清單',
    'loa': '音訊清單',
    'lot': '表格清單',
    'lov': '視訊清單',
}

export { 
    DISPLAY,
    NOT_SUPPORTED_THEMES, 
    TREE,
    SAVE_DELAY,
    SSV,
}
