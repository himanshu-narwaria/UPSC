import { Marked } from 'marked'
import { memo } from 'react'
import { assetUrl } from '../lib/bank'

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

const md = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    // Figures are stored by bare file name; they live in /figures. Each opens full size on a tap, so a
    // passage printed as an image can be zoomed on a phone.
    image({ href, text }) {
      const src = /^(https?:|data:|\/)/.test(href) ? href : assetUrl('figures/' + href)
      const alt = /^passage/i.test(text ?? '') ? `${text}: the passage as printed in the question paper` : text || 'figure'
      return `<a class="figure-link" href="${escapeAttr(src)}" target="_blank" rel="noopener" title="Open full size"><img class="figure" src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="lazy"></a>`
    },
    table(token) {
      // wrap tables so wide ones scroll inside the card instead of the page
      const head = token.header.map((c) => `<th>${this.parser.parseInline(c.tokens)}</th>`).join('')
      const blankHead = token.header.every((c) => !c.text.trim())
      const rows = token.rows
        .map((r) => '<tr>' + r.map((c) => `<td>${this.parser.parseInline(c.tokens)}</td>`).join('') + '</tr>')
        .join('')
      return `<div class="table-wrap"><table>${blankHead ? '' : `<thead><tr>${head}</tr></thead>`}<tbody>${rows}</tbody></table></div>`
    },
  },
})

interface Props {
  text: string
  inline?: boolean
  className?: string
}

/** Renders question-bank Markdown. The content is our own data file, not user input. */
export const Markdown = memo(function Markdown({ text, inline, className }: Props) {
  const html = inline
    ? (md.parseInline(text, { async: false }) as string)
    : (md.parse(text, { async: false }) as string)
  const Tag = inline ? 'span' : 'div'
  return <Tag className={'md ' + (className ?? '')} dangerouslySetInnerHTML={{ __html: html }} />
})
