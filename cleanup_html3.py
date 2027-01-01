with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'r', encoding='utf-8') as f:
    content = f.read()

# Find the module script tag
module_script_tag = "<script type='module' src='js/main.js'></script>"
module_script_pos = content.find(module_script_tag)
print(f'Module script at position: {module_script_pos}')

# Find the appContainer opening tag
app_container_start = content.find('<div id="appContainer"')
print(f'AppContainer start at position: {app_container_start}')

# Find ALL </div> positions between appContainer start and module script
import re
div_ends = [m.start() for m in re.finditer(r'</div>', content[app_container_start:module_script_pos])]
div_ends = [app_container_start + pos for pos in div_ends]
print(f'Found {len(div_ends)} </div> tags between appContainer and module script')

# The appContainer closing tag should be the LAST </div> before the module script
# that is at indent level 2 (two spaces)
# Let's check the last few
for pos in div_ends[-10:]:
    context = content[max(0,pos-5):pos+6]
    print(f'  Position {pos}: {repr(context)}')

# The correct one should be '  </div>' (two spaces) and be the last such before module script
app_container_end = None
for pos in reversed(div_ends):
    if content[pos-2:pos] == '  ':
        app_container_end = pos + 6  # include </div>
        break

print(f'AppContainer end at position: {app_container_end}')

if app_container_end is None:
    # Fallback: last </div> before module script
    app_container_end = div_ends[-1] + 6
    print(f'Fallback AppContainer end at position: {app_container_end}')

# Show context
print('--- Around appContainer end ---')
print(repr(content[app_container_end-100:app_container_end+100]))
print('--- Around module script ---')
print(repr(content[module_script_pos-100:module_script_pos+100]))

# Now construct the new content: keep everything up to and including appContainer end,
# then add newline, then module script tag, then </body></html>
new_content = content[:app_container_end] + "\n\n" + module_script_tag + "\n</body>\n</html>"

with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'w', encoding='utf-8') as f:
    f.write(new_content)

print("Done! File cleaned.")