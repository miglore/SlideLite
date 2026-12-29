"""Run from the repository root after page.py. No physical printer needed."""
import base64
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import fitz
from playwright.sync_api import sync_playwright


def wait_for(page, condition):
    for _ in range(100):
        if page.evaluate(condition):
            return
        page.wait_for_timeout(50)
    raise TimeoutError(condition)


def import_slides(page, file, legacy):
    def send(value):
        page.evaluate('s => send(s)', value)

    send('start:演示 文稿.' + ('ppt' if legacy else 'pptx'))
    raw = file.read_bytes()
    for i in range(0, len(raw), 196608):
        send('part:' + base64.b64encode(raw[i:i+196608]).decode())
    wait_for(page, 'working')
    send('legacy' if legacy else 'open')
    wait_for(page, '!working && !!ed')
    assert page.evaluate('ed.document.slideCount') == 2


def preview(page, pages):
    page.evaluate('log.splice(0)')
    page.click('#preview')
    wait_for(page, "log.includes('print')")
    assert page.evaluate("""Array.from(document.querySelectorAll('.sheet'),
                            s => Number(s.dataset.page))""") == pages
    pdf = page.pdf(prefer_css_page_size=True, print_background=False)
    with fitz.open(stream=pdf, filetype='pdf') as doc:
        assert len(doc) == len(pages)
        texts = []
        for sheet, number in zip(doc, pages):
            content = ''.join(sheet.get_text().split())
            texts.append(content)
            assert ('01' if number == 1 else '02') in content, content
            assert '打印演示文稿' not in content and '另存为PPTX' not in content
            assert sheet.rect.width > sheet.rect.height
            # A single, centered 16:9 background should span the page continuously.
            pix = sheet.get_pixmap(matrix=fitz.Matrix(.5, .5))
            for y in range(int(pix.height * .17), int(pix.height * .83)):
                assert min(pix.pixel(int(.06 * pix.width), y)) < 248, (number, y)
    page.evaluate("window.dispatchEvent(new Event('afterprint'))")
    assert page.locator('#paper .sheet').count() == 0
    return texts


def run(browser, old):
    page = browser.new_page(viewport={'width': 1220, 'height': 760})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("""
        window.chrome = window.chrome || {};
        window.log = [];
        window.chrome.webview = {
            postMessage: s => log.push(s),
            addEventListener: (_, cb) => {window.send = s => cb({data:s})}
        };
    """)
    page.goto(Path('page.html').absolute().as_uri())
    page.click('#settings')
    page.evaluate("send('defaults:10')")
    assert page.inner_text('#isPpt') == '已设为轻映'
    assert page.inner_text('#isPptx') == '未检测到关联'
    page.click('#register')
    assert page.evaluate('log.includes("register")')
    page.click('#prefClose')
    for file, legacy in [(Path('sample.pptx'), False), (old, True)]:
        import_slides(page, file, legacy)
        page.keyboard.press('Control+p')
        page.wait_for_selector('#printDlg[open]')
        preview(page, [1, 2])
        page.locator('.pptxjs-thumb').nth(1).click()
        page.click('#printBtn')
        page.click('input[value=current]')
        preview(page, [2])
        page.click('#printBtn')
        for bad in ['3', '0', '2-1', '1,,2']:
            page.fill('#pages', bad)
            page.click('#preview')
            assert page.inner_text('#pageErr')
        page.fill('#pages', '1')
        preview(page, [1])
        page.click('#printBtn')
        page.fill('#pages', '1，2-2,2')
        preview(page, [1, 2])
        page.click('#printBtn')
        page.click('#cancelPrint')
        print(file.name, 'passed')
    page.locator('.pptxjs-thumb').nth(0).click()
    page.locator('.pptxjs-editor-stage .pptxjs-active .text-block').filter(
        has_text='从这里开始').first.dblclick()
    page.locator('textarea').fill('打印前修改')
    page.keyboard.press('Control+p')
    page.click('input[value=current]')
    assert '打印前修改' in preview(page, [1])[0]
    page.click('#save')
    wait_for(page, "log.includes('end')")
    assert not errors, errors
    print('Print after editing passed')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        out = Path(tmp).resolve()
        subprocess.run(['soffice', '-env:UserInstallation=' + (out/'lo').as_uri(),
                        '--headless', '--convert-to', 'ppt:MS PowerPoint 97',
                        '--outdir', out, 'sample.pptx'], check=True)
        old = out/'converted.pptx'
        subprocess.run([sys.executable, '-m', 'ppt2pptx', out/'sample.ppt',
                        '-o', old], cwd='ppt2', check=True)
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'))
        run(browser, old)
        browser.close()
