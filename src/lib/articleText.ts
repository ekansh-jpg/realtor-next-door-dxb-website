// Article section text supports two light markups, shared by the app and scripts/prerender.mjs:
//   - a blank line ("\n\n") starts a new paragraph
//   - [label](/path) is an internal link; [label](https://...) opens an external site
export type ArticleSegment = { text: string; href?: string };

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

export const articleParagraphs = (text: string): ArticleSegment[][] =>
  text.split(/\n{2,}/).map((para) => {
    const out: ArticleSegment[] = [];
    let last = 0;
    for (const m of para.matchAll(LINK)) {
      if (m.index! > last) out.push({ text: para.slice(last, m.index) });
      out.push({ text: m[1], href: m[2] });
      last = m.index! + m[0].length;
    }
    if (last < para.length) out.push({ text: para.slice(last) });
    return out;
  });

export const articlePlainText = (text: string) => text.replace(LINK, "$1");
