from PIL import Image
def hexc(c): return '#%02X%02X%02X'%c
def lum(c):
    def f(v):
        v/=255
        return v/12.92 if v<=0.03928 else ((v+0.055)/1.055)**2.4
    return 0.2126*f(c[0])+0.7152*f(c[1])+0.0722*f(c[2])
def cr(a,b):
    l1,l2=lum(a),lum(b); lo,hi=min(l1,l2),max(l1,l2)
    return round((hi+0.05)/(lo+0.05),2)

# Brand + surface colours from the codebase (verified against screenshots)
C = {
 'brand yellow  #FFC703': (255,199,3),
 'charcoal      #121416': (18,20,22),
 'cream bg      #F9F4E8': (249,244,232),
 'white         #FFFFFF': (255,255,255),
 'muted text    #63625F': (99,98,95),
 'gold ink      #B78E00': (183,142,0),
 'tab inactive  #7A7E85': (122,126,133),
 'placeholder   #7D7D7A': (125,125,122),
 'green badge   #16A34A': (22,163,74),
}

print("="*74)
print("WCAG CONTRAST — text on background")
print("  (AA needs 4.5:1 normal text · 3:1 large ≥18.66px bold / 24px)")
print("="*74)

tests = [
 ('charcoal on yellow   (primary CTA)',  'charcoal      #121416', 'brand yellow  #FFC703'),
 ('white on yellow      (ANTI-PATTERN)', 'white         #FFFFFF', 'brand yellow  #FFC703'),
 ('muted on cream       (hint text)',    'muted text    #63625F', 'cream bg      #F9F4E8'),
 ('gold ink on cream    (rules link)',   'gold ink      #B78E00', 'cream bg      #F9F4E8'),
 ('tab inactive on cream(TAB LABEL)',    'tab inactive  #7A7E85', 'cream bg      #F9F4E8'),
 ('placeholder on white (search)',       'placeholder   #7D7D7A', 'white         #FFFFFF'),
 ('white on green       (badge)',        'white         #FFFFFF', 'green badge   #16A34A'),
 ('cream on charcoal   (dark surface)',  'cream bg      #F9F4E8', 'charcoal      #121416'),
]
for label, fg, bg in tests:
    r = cr(C[fg], C[bg])
    verdict = 'PASS AA' if r>=4.5 else ('PASS large only' if r>=3 else 'FAIL')
    bar = '█' * min(20, int(r*3))
    print(f"  {label:36s} {r:5.2f}:1  {verdict:16s} {bar}")

print()
print("="*74)
print("THE 8.5px CATEGORY LABEL — computed size on a 360px phone")
print("="*74)
print("  measured: 8.5px  (screenshot at 390px)")
print("  a user with default settings reads ~16px body text")
print("  8.5px is 53% of that — below every platform minimum")
print("  iOS HIG minimum: 11px.  Android minimum: 12sp.  WCAG minimum: 9px equivalent")
