with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'r', encoding='utf-8') as f:
    content = f.read()

# Find the module script tag
module_script_tag = "<script type='module' src='js/main.js'></script>"
module_script_pos = content.find(module_script_tag)
print(f'Module script at position: {module_script_pos}')

# Find the INLINE script tag that starts the old code block
# It should be a <script> tag (not type="module") after the appContainer
inline_script_pos = content.find('<script>', 0, module_script_pos)
# But there might be multiple <script> tags. Let's find the last one before module script
import re
script_tags = [(m.start(), m.group()) for m in re.finditer(r'<script[^>]*>', content)]
script_tags = [(pos, tag) for pos, tag in script_tags if pos < module_script_pos]
print(f'Found {len(script_tags)} script tags before module script:')
for pos, tag in script_tags:
    print(f'  Position {pos}: {tag}')

# The last non-module script tag should be the inline script block
inline_script_start = None
for pos, tag in reversed(script_tags):
    if 'module' not in tag:
        inline_script_start = pos
        print(f'Inline script starts at: {inline_script_start}')
        break

# Find the closing </script> tag for that inline script
if inline_script_start:
    inline_script_end_tag = content.find('</script>', inline_script_start)
    print(f'Inline script ends at: {inline_script_end_tag}')
    inline_script_end = inline_script_end_tag + 9  # include </script>
    print(f'Context after inline script: {repr(content[inline_script_end:inline_script_end+100])}')

# Now find the appContainer closing tag - it should be BEFORE the inline script
# The appContainer closes with "  </div>" (two spaces)
import re
div_ends = [(m.start(), m.group()) for m in re.finditer(r'  </div>', content)]
div_ends = [(pos, match) for pos, match in div_ends if pos < inline_script_start]
print(f'Found {len(div_ends)} "  </div>" tags before inline script')

# The appContainer closing should be the last one
if div_ends:
    app_container_end_pos = div_ends[-1][0]
    print(f'AppContainer end at position: {app_container_end_pos}')
    print(f'Context: {repr(content[app_container_end_pos-100:app_container_end_pos+100])}')
    app_container_end_inclusive = app_container_end_pos + 6

    # New content: everything up to appContainer end, then module script
    new_content = content[:app_container_end_inclusive] + "\n\n" + module_script_tag + "\n</body>\n</html>"
    
    with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'w', encoding='utf-8') as f:
        f.write(new_content)
    
    print("Done! File cleaned.")
    print(f'New file length: {len(new_content)}')
else:
    print("ERROR: Could not find appContainer end")