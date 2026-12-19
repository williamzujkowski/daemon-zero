/**
 * #757: the update probe reads `script[src]` and `link[href]` only from real tags, the way the HTML tokenizer sees
 * them, and stops at anything it does not model, which can only drop references.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { shellReferences } from '../src/app/shellReferences';

describe('shellReferences', () => {
  it('reads script src and link href in every attribute form, in order', () => {
    expect(shellReferences('<script src="a.js"></script><LINK REL=stylesheet HREF=b.css><script defer src = \'c.js\'></script>' +
      '<link href=d.css/>')).toEqual(['a.js', 'b.css', 'c.js', 'd.css/']);
  });

  it('reads nothing from comments, raw-text elements, other tags or text', () => {
    const html = '<!-- <script src="1.js"></script> --><!--><script src="2.js"></script>' +
      '<!---><script src="3.js"></script><!-- x --!><script src="4.js"></script>' +
      '<!doctype html><?xml src="no.js"?></p foo="<script src=no.js>"></><img src="no.js"><a href="no.js">' +
      '<title><script src="no.js"></TITLE ><style></title><script src="no.js"></style><textarea><link href="no.js"></textarea>' +
      '<noscript><script src="no.js"></script></noscript><script>var s = "<script src=no.js>";</script/>' +
      '</ <script src="no.js"></ x href="no.js"></1 src=no.js>' +
      // `</script` ends a script only before a space, `/` or `>`; `<!x` opens a bogus comment that runs to `>` (#762).
      '<script>var t = "</scripts><script src=no.js>";</script><!x <script src="no.js">' +
      'src="no.js" 1 < 2 <script src="5.js"></script>';
    expect(shellReferences(html)).toEqual(['2.js', '3.js', '4.js', '5.js']);
  });

  it('keeps the first of repeated attributes, skips a value it cannot read, and reads a bare attribute as empty', () => {
    expect(shellReferences('<script src="a.js" src="b.js"></script>')).toEqual(['a.js']);
    expect(shellReferences('<script src=a"b.js></script><script src=c.js></script>')).toEqual(['c.js']);
    expect(shellReferences('<script async src></script><script src=></script>')).toEqual(['', '']);
    expect(shellReferences('<script =x src="a.js"></script>')).toEqual(['a.js']);
  });

  it.each([
    ['a quote that never closes', '<script src="a.js"></script><script src="b.js" data-x="open></script>'],
    ['an unquoted value at the end', '<script src="a.js"></script><script src=b.js'],
    ['a tag that never closes', '<script src="a.js"></script><link href="b.css"'],
    ['a comment that never closes', '<script src="a.js"></script><!-- <script src="b.js"></script>'],
    ['a doctype that never closes', '<script src="a.js"></script><!doctype html'],
    ['an end tag that never closes', '<script src="a.js"></script></p <script src="b.js"'],
    ['a raw-text element that never closes', '<script src="a.js"></script><style><script src="b.js"></script>'],
    ['a script whose text opens an HTML comment', '<script src="a.js"></script><script><!-- </script><script src="b.js"></script>'],
    ['plaintext', '<script src="a.js"></script><plaintext><script src="b.js"></script>'],
    // Not modelled (#762, #827): foreign content and template content.
    ['svg', '<script src="a.js"></script><svg><![CDATA[ > <script src="b.js"></script> ]]></svg>'],
    ['math', '<script src="a.js"></script><MATH><script src="b.js"></script></MATH>'],
    ['template', '<script src="a.js"></script><Template><script src="t.js"></script></template><script src="b.js"></script>'],
  ])('stops at %s, keeping only what came before', (_name, html) => {
    expect(shellReferences(html)).toEqual(['a.js']);
  });

  it.each([
    // Character references are not decoded (#762); a reference changes only the value, never where the tag ends (#827).
    ['a character reference in a script src', '<script src="a.js"></script><script src="b&amp;c.js"></script><script src="d.js"></script>'],
    ['a character reference in a link href', '<script src="a.js"></script><link href=b&#46;css><script src="d.js"></script>'],
    // The dropped script's text is still raw text: a tag written there is not loaded by the browser (#828 review).
    ['a character reference in a script src, skipping its text', '<script src="a.js"></script><script src="b&amp;c.js">' +
      '<script src="no.js"></script><script src="d.js"></script>'],
  ])('drops only %s and reads on', (_name, html) => {
    expect(shellReferences(html)).toEqual(['a.js', 'd.js']);
  });

  it.each([
    // The running document resolves every reference against its base wherever the <base> sits (#827).
    ['a base tag before the references', '<base href="/elsewhere/"><script src="a.js"></script>'],
    ['a base tag after the references', '<script src="a.js"></script><BASE\thref=/elsewhere/>'],
    ['a base tag without href', '<script src="a.js"></script><base target="_blank">'],
    ['a self-closing base tag', '<script src="a.js"></script><base/>'],
    // After any other stop the rest is not modelled, so a <base> anywhere in it, even in text, is taken as real.
    ['a base tag after foreign content', '<script src="a.js"></script><svg></svg><base href="/elsewhere/">'],
    ['a base tag after a template', '<script src="a.js"></script><template></template><base href="/elsewhere/">'],
    ['a base tag after an inline script that opens a comment', '<script src="a.js"></script><script><!-- </script><base href=/x/>'],
    ['base text after foreign content', '<script src="a.js"></script><math><!-- <base href=/x/> -->'],
  ])('reads nothing from a shell with %s', (_name, html) => {
    expect(shellReferences(html)).toBeNull();
  });

  it.each([
    ['in a comment', '<script src="a.js"></script><!-- <base href="/x/"> -->'],
    ['in inline script text', '<script src="a.js"></script><script>var b = "<base href=/x/>";</script>'],
    ['as an end tag or a longer name', '<script src="a.js"></script></base><basefont><bases href=/x/>'],
    // Past a stop only a <base start tag counts, and only from the stop on (#828 review).
    ['as a longer name after a stop', '<script src="a.js"></script><svg></svg><basefont>'],
    ['in a comment before a stop', '<!-- <base> --><script src="a.js"></script><svg>'],
  ])('reads a base tag %s as not a base tag', (_name, html) => {
    expect(shellReferences(html)).toEqual(['a.js']);
  });

  it('reads the published shell shape: the inline bootstraps are skipped, the entry script is read', () => {
    const html = readFileSync('tests/fixtures/web-shell.html', 'utf8');
    expect(shellReferences(html)).toEqual(['/daemon-zero/favicon.ico', './manifest.webmanifest', './pwa-icon-192.png',
      '/daemon-zero/_expo/static/js/web/index-3766c288125f0cccff490a0945bd707d.js']);
  });

  it.each([
    // The `<a` tag runs to the last tag's `>`, so the script after it is never read.
    ['a large malformed page', 'src= = = href href <a <!x <? </ '.repeat(5_000), []],
    // A long run of each closing form: a reader that searches for each form apart runs past the whole run of the
    // other form per comment (#760 review).
    ['many closed comments', '<!-- a -->'.repeat(20_000) + '<!-- b --!>'.repeat(20_000), ['z.js']],
  ])('reads %s in linear time', (_name, page, expected) => {
    const started = performance.now();
    expect(shellReferences(page + '<script src="z.js"></script>')).toEqual(expected);
    // Generous for a loaded CI runner; the linear reader takes milliseconds, the quadratic one took 10.5 s locally.
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
