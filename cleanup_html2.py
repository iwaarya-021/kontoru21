with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'r', encoding='utf-8') as f:
    content = f.read()

# Find the module script tag
module_script_tag = "<script type='module' src='js/main.js'></script>"
module_script_pos = content.find(module_script_tag)
print(f'Module script at position: {module_script_pos}')

# Find the appContainer opening tag
app_container_start = content.find('<div id="appContainer"')
print(f'AppContainer start at position: {app_container_start}')

# Find the matching closing </div> for appContainer
# We need to count nesting level
pos = app_container_start
depth = 0
app_container_end = -1
while pos < module_script_pos:
    # Find next tag
    next_open = content.find('<div', pos + 1)
    next_close = content.find('</div>', pos + 1)
    
    if next_close == -1 or (next_open != -1 and next_open < next_close):
        # Opening div tag
        # But we need to be careful - it could be a self-closing or attribute
        # Simple approach: count <div and </div>
        if next_open < module_script_pos:
            depth += 1
            pos = next_open
        else:
            break
    else:
        # Closing div tag
        depth -= 1
        if depth == 0:
            app_container_end = next_close + 6  # include </div>
            break
        pos = next_close

print(f'AppContainer end at position: {app_container_end}')

if app_container_end == -1:
    # Fallback: find the last '  </div>' before module script
    app_container_end = content.rfind('  </div>', 0, module_script_pos)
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