with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'r', encoding='utf-8') as f:
    content = f.read()

# Find the module script tag
module_script_tag = "<script type='module' src='js/main.js'></script>"
module_script_pos = content.find(module_script_tag)
print(f'Module script at position: {module_script_pos}')

# Find the closing </div> of appContainer before that
# The appContainer closes with '  </div>' (two spaces then </div>)
app_container_end = content.rfind('  </div>', 0, module_script_pos)
print(f'AppContainer end at position: {app_container_end}')

# Show context around both
print('--- Around appContainer end ---')
print(repr(content[app_container_end-50:app_container_end+200]))
print('--- Around module script ---')
print(repr(content[module_script_pos-200:module_script_pos+100]))

# Now construct the new content: keep everything up to and including appContainer end,
# then add newline, then module script tag, then rest
new_content = content[:app_container_end+6] + "\n\n" + module_script_tag + "\n</body>\n</html>"

with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'w', encoding='utf-8') as f:
    f.write(new_content)

print("Done! File cleaned.")