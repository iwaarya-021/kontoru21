with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'r', encoding='utf-8') as f:
    content = f.read()

# Find the module script tag
module_script_tag = "<script type='module' src='js/main.js'></script>"
module_script_pos = content.find(module_script_tag)
print(f'Module script at position: {module_script_pos}')

# Find the appContainer closing tag
# It's "  </div>" followed by many newlines then the raw JS code
app_container_end = content.find('  </div>\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n          cache: "no-store"')
if app_container_end == -1:
    # Try with fewer newlines
    app_container_end = content.find('  </div>\n\n\n\n\n\n')
print(f'AppContainer end at position: {app_container_end}')

if app_container_end != -1:
    app_container_end_inclusive = app_container_end + 6  # include </div>
    print(f'Context before: {repr(content[app_container_end-50:app_container_end+6])}')
    print(f'Context after: {repr(content[app_container_end_inclusive:app_container_end_inclusive+100])}')
    
    # New content: everything up to appContainer end, then module script
    new_content = content[:app_container_end_inclusive] + "\n\n" + module_script_tag + "\n</body>\n</html>"
    
    with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'w', encoding='utf-8') as f:
        f.write(new_content)
    
    print("Done! File cleaned.")
    print(f'New file length: {len(new_content)}')
else:
    print("ERROR: Could not find appContainer end")