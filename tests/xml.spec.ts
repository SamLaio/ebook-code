import { describe, expect, it } from 'vitest'
import { domToXml } from '../src/utils/xml'

function documentWithRoot(name: string, namespace: string) {
    const root = {
        tagName: name,
        localName: name,
        namespaceURI: namespace,
        attributes: [{ name: 'xmlns', value: namespace }],
        childNodes: [],
    }

    return { nodeName: '#document', documentElement: root, childNodes: [root] } as unknown as Document
}

describe('XML document serialization', () => {
    it('does not insert an NCX doctype into an OPF package', () => {
        const xml = domToXml(documentWithRoot('package', 'http://www.idpf.org/2007/opf'), 'xml')
        expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>')
        expect(xml).toContain('<package xmlns="http://www.idpf.org/2007/opf"')
        expect(xml).not.toContain('<!DOCTYPE ncx')
    })

    it('retains the NCX doctype for navigation documents', () => {
        const xml = domToXml(documentWithRoot('ncx', 'http://www.daisy.org/z3986/2005/ncx/'), 'xml')
        expect(xml).toContain('<!DOCTYPE ncx PUBLIC')
        expect(xml).toContain('<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"')
    })
})
