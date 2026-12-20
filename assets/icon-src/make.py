"""Haus Marks icon: SVG sources and every PNG the app uses. Run: python3 assets/icon-src/make.py"""
import os, cairosvg
HERE = os.path.dirname(os.path.abspath(__file__)); IMG = os.path.join(HERE, '..', 'images')

BG = '''<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#33237a"/><stop offset="0.55" stop-color="#1c1a52"/><stop offset="1" stop-color="#11143a"/>
  </linearGradient>
  <radialGradient id="g1" cx="0.18" cy="0.12" r="0.6"><stop offset="0" stop-color="#4f7bff" stop-opacity="0.55"/><stop offset="1" stop-color="#4f7bff" stop-opacity="0"/></radialGradient>
  <radialGradient id="g2" cx="0.92" cy="0.95" r="0.65"><stop offset="0" stop-color="#e05bd0" stop-opacity="0.5"/><stop offset="1" stop-color="#e05bd0" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1024" height="1024" fill="url(#bg)"/><rect width="1024" height="1024" fill="url(#g1)"/><rect width="1024" height="1024" fill="url(#g2)"/>'''

def mark(scale=1.0, mono=False):
    # "HM roof": a roof over an M (Haus Marks), with one warm light under the peak.
    # The same shapes are the in-app loader (src/components/HausLoader.tsx): the M draws itself in.
    roof = 'M 164 430 L 512 143 L 860 430'
    m = 'M 246 860 V 532 L 512 737 L 778 532 V 860'
    light = '#ffffff' if mono else '#ffd37a'
    glow = '' if mono else f'''<radialGradient id="glow"><stop offset="0" stop-color="#ffd37a" stop-opacity="0.7"/><stop offset="0.45" stop-color="#ffb347" stop-opacity="0.2"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
      <circle cx="512" cy="358" r="150" fill="url(#glow)"/>'''
    stroke = 'fill="none" stroke="#ffffff" stroke-width="72" stroke-linejoin="round" stroke-linecap="round"'
    return f'''<g transform="translate(512 512) scale({scale}) translate(-512 -512)">
      {glow}
      <path d="{roof}" {stroke}/>
      <path d="{m}" {stroke}/>
      <circle cx="512" cy="358" r="56" fill="{light}"/>
    </g>'''

def svg(body): return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">{body}</svg>'

files = {
    'icon.svg': svg(BG + mark(0.92)),
    'background.svg': svg(BG),
    'foreground.svg': svg(mark(0.68)),
    'monochrome.svg': svg(mark(0.68, mono=True)),
    'mark.svg': svg(mark(1.0)),
}
for name, s in files.items():
    open(os.path.join(HERE, name), 'w').write(s)

def png(name, out, size):
    cairosvg.svg2png(bytestring=files[name].encode(), write_to=os.path.join(IMG, out), output_width=size, output_height=size)

png('icon.svg', 'icon.png', 1024)
png('background.svg', 'android-icon-background.png', 512)
png('foreground.svg', 'android-icon-foreground.png', 512)
png('monochrome.svg', 'android-icon-monochrome.png', 432)
png('icon.svg', 'favicon.png', 48)
png('mark.svg', 'splash-icon.png', 512)

# Android status-bar notification icon: white mark on transparent, filling most of the square
files['notification.svg'] = svg(mark(1.3, mono=True))
open(os.path.join(HERE, 'notification.svg'), 'w').write(files['notification.svg'])
png('notification.svg', 'notification-icon.png', 96)

# iOS / Expo icon composer layer uses the same mark
open(os.path.join(HERE, '..', 'expo.icon', 'Assets', 'haus-marks.svg'), 'w').write(files['mark.svg'])
