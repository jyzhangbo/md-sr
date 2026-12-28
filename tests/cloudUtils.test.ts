import { describe, expect, it } from 'vitest'
import {
  extractRelativeImageRefs,
  normalizeRemoteBasePath,
  parseWebDavPropfindXml,
  resolveWindowsUniqueName
} from '../src/main/services/cloud/cloudUtils'

describe('cloudUtils', () => {
  describe('resolveWindowsUniqueName', () => {
    it('returns original name when no collision exists', () => {
      expect(resolveWindowsUniqueName('note.md', ['other.md'])).toBe('note.md')
    })

    it('appends (1), (2) case-insensitively on collision', () => {
      expect(resolveWindowsUniqueName('Note.md', ['note.md'])).toBe('Note (1).md')
      expect(resolveWindowsUniqueName('note.md', ['NOTE.MD', 'note (1).md'])).toBe('note (2).md')
    })

    it('handles extensionless filenames', () => {
      expect(resolveWindowsUniqueName('README', ['readme', 'README (1)'])).toBe('README (2)')
    })
  })

  describe('extractRelativeImageRefs', () => {
    it('extracts markdown and HTML relative images, deduplicates, and skips remote/unsafe paths', () => {
      const md = [
        '![a](./assets/pic1.png "title")',
        '![dup](assets/pic1.png)',
        '![web](https://example.com/x.png)',
        '![data](data:image/png;base64,abc)',
        '![abs](C:\\Users\\demo\\a.png)',
        '![escape](../secret/a.png)',
        '<img src="note.assets/flow%20diagram.webp" alt="flow" />',
        '![doc](./other.md)'
      ].join('\n')

      expect(extractRelativeImageRefs(md)).toEqual([
        'assets/pic1.png',
        'note.assets/flow diagram.webp'
      ])
    })
  })

  describe('normalizeRemoteBasePath', () => {
    it('normalizes slashes cleanly', () => {
      expect(normalizeRemoteBasePath('/md-sr/')).toBe('md-sr')
      expect(normalizeRemoteBasePath(' \\notes\\sync\\ ')).toBe('notes/sync')
      expect(normalizeRemoteBasePath('/')).toBe('')
    })
  })

  describe('parseWebDavPropfindXml', () => {
    it('parses direct child markdown files across XML namespace prefixes and ignores folders/non-md', () => {
      const xml = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:">
  <d:response>
    <d:href>/dav/md-sr/</d:href>
    <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat>
  </d:response>
  <d:response>
    <d:href>/dav/md-sr/assets/</d:href>
    <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat>
  </d:response>
  <d:response>
    <d:href>/dav/md-sr/nested/ignore.md</d:href>
    <d:propstat><d:prop><d:getcontentlength>10</d:getcontentlength></d:prop></d:propstat>
  </d:response>
  <d:response>
    <d:href>/dav/md-sr/image.png</d:href>
    <d:propstat><d:prop><d:getcontentlength>1024</d:getcontentlength></d:prop></d:propstat>
  </d:response>
  <D:response xmlns:D="DAV:">
    <D:href>/dav/md-sr/%E5%B7%A5%E4%BD%9C%E7%AC%94%E8%AE%B0.md</D:href>
    <D:propstat>
      <D:prop>
        <D:getcontentlength>2048</D:getcontentlength>
        <D:getlastmodified>Mon, 28 Dec 2026 12:00:00 GMT</D:getlastmodified>
        <D:getetag>"abc123"</D:getetag>
      </D:prop>
    </D:propstat>
  </D:response>
  <response>
    <href>/dav/md-sr/guide.markdown</href>
    <propstat>
      <prop>
        <getcontentlength>512</getcontentlength>
        <getlastmodified>Sun, 27 Dec 2026 12:00:00 GMT</getlastmodified>
      </prop>
    </propstat>
  </response>
</d:multistatus>`

      const result = parseWebDavPropfindXml(xml, '/dav/md-sr/')
      expect(result).toHaveLength(2)
      expect(result[0]).toMatchObject({
        name: '工作笔记.md',
        size: 2048,
        sha: 'abc123'
      })
      expect(result[1]).toMatchObject({
        name: 'guide.markdown',
        size: 512
      })
    })
  })
})
