/**
 * 把收件里的本地材料组装成一个自包含的离线页（iframe srcdoc 用）：
 * - 首页 HTML 来自交接件里实际取得的内容，原样复放；
 * - 剥掉对线上脚本的引用（如 ./desk.js），离线页不允许回线上地址取文件；
 * - 沿线脚本若已收录，原文内联执行并把 renderProfile 暴露给页面；
 * - CSP 禁止一切网络加载：即使页面里残留引用，浏览器也不会发出请求。
 */

// 捕获首页里引用的线上脚本（src=...）一律剥除，离线页不去线上地址取回。
const EXTERNAL_SCRIPT_RE = /<script\b[^>]*\bsrc\s*=\s*("[^"]*"|'[^']*')[^>]*>\s*<\/script>/gi

const CSP_META =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; font-src data:" />'

// 点击「查看沿线剖面」的接线：只调用本地材料里实际存在的脚本，
// 结果通过 handoff-profile-result 事件回传给外层复查页记录结论。
const HARNESS_SCRIPT = `<script type="module">
(() => {
  const button = document.querySelector('#open')
  if (!button) return
  button.addEventListener('click', () => {
    let ok = false
    try {
      if (typeof window.__handoffRenderProfile === 'function') {
        window.__handoffRenderProfile(document.querySelector('#profile'))
        ok = document.querySelectorAll('#profile li').length > 0
      }
    } catch (err) {
      ok = false
    }
    document.dispatchEvent(new CustomEvent('handoff-profile-result', { detail: { ok } }))
  })
})()
</script>`

function injectIntoHead(html: string, fragment: string): string {
  if (/<head(\s[^>]*)?>/i.test(html)) {
    return html.replace(/<head(\s[^>]*)?>/i, (match) => `${match}\n${fragment}`)
  }
  return `${fragment}\n${html}`
}

function injectBeforeBodyEnd(html: string, fragment: string): string {
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${fragment}\n</body>`)
  }
  return `${html}\n${fragment}`
}

/**
 * @param homeHtml 收件里实际取得的图册首页内容
 * @param profileJs 收件里实际取得的沿线脚本内容；未收录时传 null，
 *                  离线页不会因此去线上地址取回缺失脚本。
 */
export function buildAtlasReplayDoc(homeHtml: string, profileJs: string | null): string {
  let doc = homeHtml.replace(EXTERNAL_SCRIPT_RE, '')
  doc = injectIntoHead(doc, CSP_META)
  if (profileJs !== null) {
    // 沿线脚本原文执行（export 在模块脚本里合法），再把渲染函数暴露给接线脚本。
    const profileBlock = `<script type="module">\n${profileJs}\nwindow.__handoffRenderProfile = typeof renderProfile === 'function' ? renderProfile : null;\n</script>`
    doc = injectBeforeBodyEnd(doc, profileBlock)
  }
  doc = injectBeforeBodyEnd(doc, HARNESS_SCRIPT)
  return doc
}
