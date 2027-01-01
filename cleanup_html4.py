with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'r', encoding='utf-8') as f:
    content = f.read()

# Find the module script tag
module_script_tag = "<script type='module' src='js/main.js'></script>"
module_script_pos = content.find(module_script_tag)
print(f'Module script at position: {module_script_pos}')

# Find the scanModal closing - it ends with "    </div>" (4 spaces) for the backdrop
# Then appContainer ends with "  </div>" (2 spaces)
# Let's find the scanModal first
scan_modal_start = content.find('id="scanModal"')
print(f'scanModal start at position: {scan_modal_start}')

# Find the closing of scanModal backdrop (the outermost div of scanModal)
# scanModal structure: backdrop div -> card div -> ... -> ends with two </div>
# The backdrop has class="scan-modal-backdrop"
# After scanModal, there should be the appContainer closing tag

# Find the appContainer closing tag - it's the LAST "  </div>" before the module script
import re
div_ends = [(m.start(), m.group()) for m in re.finditer(r'  </div>', content)]
# Filter to those before module script
div_ends = [(pos, match) for pos, match in div_ends if pos < module_script_pos]
print(f'Found {len(div_ends)} "  </div>" tags before module script')

# The appContainer closing should be the last one
if div_ends:
    app_container_end_pos = div_ends[-1][0]
    print(f'AppContainer end at position: {app_container_end_pos}')
    print(f'Context: {repr(content[app_container_end_pos-100:app_container_end_pos+100])}')

# Now we need to verify this is correct - it should be right after scanModal
# Let's check what's between scanModal end and appContainer end
scan_modal_end = content.find('    </div>\n  </div>', scan_modal_start)
if scan_modal_end == -1:
    scan_modal_end = content.find('    </div>\n\n  </div>', scan_modal_start)
if scan_modal_end == -1:
    # Try to find the end of scanModal by looking for the pattern
    # scanModal ends with: </div> (card) </div> (backdrop)
    # Then appContainer ends with: </div>
    pass

# Actually, let's just find the position right after scanModal
# The scanModal backdrop closes with "    </div>" (4 spaces)
# Then appContainer closes with "  </div>" (2 spaces)
# Let's find the last "    </div>" before module script that's part of scanModal
scan_modal_closes = [(m.start(), m.group()) for m in re.finditer(r'    </div>', content[scan_modal_start:module_script_pos])]
scan_modal_closes = [(scan_modal_start + pos, match) for pos, match in scan_modal_closes]
print(f'Found {len(scan_modal_closes)} "    </div>" tags in scanModal area')

# The last "    </div>" in scanModal area should be the backdrop closing
if scan_modal_closes:
    scan_backdrop_end = scan_modal_closes[-1][0] + 6  # include </div>
    print(f'ScanModal backdrop end at: {scan_backdrop_end}')
    print(f'Context: {repr(content[scan_backdrop_end-50:scan_backdrop_end+50])}')

# The appContainer end should be the next "  </div>" after scanModal backdrop end
for pos, match in div_ends:
    if pos > scan_backdrop_end:
        app_container_end_pos = pos
        print(f'AppContainer end at position: {app_container_end_pos}')
        print(f'Context: {repr(content[app_container_end_pos-50:app_container_end_pos+50])}')
        break

# Now we have the correct appContainer end position
# Keep everything up to and including appContainer end, then module script
app_container_end_inclusive = app_container_end_pos + 6  # include </div>

new_content = content[:app_container_end_inclusive] + "\n\n" + module_script_tag + "\n</body>\n</html>"

with open('C:/Users/Administrator/TimerMvpROYGG/timer_mvp_mini_ro_yggdrasil_4.html', 'w', encoding='utf-8') as f:
    f.write(new_content)

print("Done! File cleaned.")
print(f'New file length: {len(new_content)}')