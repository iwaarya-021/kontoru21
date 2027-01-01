with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'r', encoding='utf-8') as f:
    content = f.read()

import re

# Find all onclick handlers
onclick_matches = re.findall(r'onclick="([^"]+)"', content)
print('=== onclick handlers ===')
for m in onclick_matches:
    func = m.split('(')[0].split(' ')[0].strip()
    print(f'  {func} -> {m[:80]}')

# Find all onchange handlers
onchange_matches = re.findall(r'onchange="([^"]+)"', content)
print('\n=== onchange handlers ===')
for m in onchange_matches:
    func = m.split('(')[0].split(' ')[0].strip()
    print(f'  {func} -> {m[:80]}')

# Find all oninput handlers
oninput_matches = re.findall(r'oninput="([^"]+)"', content)
print('\n=== oninput handlers ===')
for m in oninput_matches:
    func = m.split('(')[0].split(' ')[0].strip()
    print(f'  {func} -> {m[:80]}')

# Find all onerror handlers
onerror_matches = re.findall(r'onerror="([^"]+)"', content)
print('\n=== onerror handlers ===')
for m in onerror_matches:
    func = m.split('(')[0].split(' ')[0].strip()
    print(f'  {func} -> {m[:80]}')