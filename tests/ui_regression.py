"""Verify the embedded UI after running page.py, without installing Windows."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from print_regression import wait_for, preview


def check(browser):
    p = browser.new_page(viewport=dict(width=704, height=471))
    errors = []
    p.on('pageerror', lambda err: errors.append(str(err)))
    p.add_init_script("""
        window.chrome = window.chrome || {};
        window.log = [];
        window.chrome.webview = {
            postMessage: s => log.push(s),
            addEventListener: (_, cb) => {window.send = s => cb({data:s})}
        };
    """)
    p.goto(Path('page.html').absolute().as_uri())
    assert p.evaluate('new Set([...document.querySelectorAll("[id]")].map(e=>e.id)).size === document.querySelectorAll("[id]").length')
    assert p.evaluate('[...document.images].every(i=>i.naturalWidth)')
    p.click('#mode')
    assert p.evaluate("log.includes('theme:dark')")
    p.click('#assoc')
    p.click('#prefCancel')
    for name, count in [('create', 1), ('report', 3), ('proposal', 3)]:
        p.click('#'+name)
        wait_for(p, '!working && !!ed')
        assert p.evaluate('ed.document.slideCount') == count
        if count > 1:
            p.click('#nextPage')
            assert p.evaluate('ed.currentSlide') == 1
        p.click('#backHome')
    p.click('#demo')
    wait_for(p, '!working && !!ed')
    for w, h in [(704, 471), (850, 610), (1280, 800), (1920, 1080)]:
        p.set_viewport_size({'width': w, 'height': h})
        p.wait_for_timeout(150)
        assert p.evaluate('ed.toolbarEl.offsetHeight < 65 && document.body.scrollWidth<=innerWidth')
        assert p.evaluate('ed.stageEl.scrollWidth<=ed.stageEl.clientWidth+1')
    p.click('#side')
    assert p.locator('.rail').is_hidden()
    p.click('#side')
    p.fill('#zoom', '175')
    assert p.inner_text('#zoomValue') == '175%'
    p.click('#minus')
    assert p.inner_text('#zoomValue') == '165%'
    p.click('#fit')
    p.click('#play')
    wait_for(p, "log.includes('show')")
    p.keyboard.press('ArrowRight')
    p.keyboard.press('Escape')
    wait_for(p, 'ed.currentSlide===1 && !view')
    p.click('#prevPage')
    p.locator('.pptxjs-active .text-block').filter(has_text='从这里开始').first.click()
    assert p.input_value('[data-tool=size]') == '54'
    assert p.evaluate('ed.firstRun().bold')
    p.click('[data-tool=bold]')
    wait_for(p, 'dirty && !ed.firstRun().bold')
    assert '未保存' in p.inner_text('#tip')
    p.click('[data-tool=undo]')
    wait_for(p, 'ed.firstRun().bold')
    p.click('#printBtn')
    preview(p, [1, 2])
    assert not errors, errors
    print('UI tests passed')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'))
        check(browser)
        browser.close()
