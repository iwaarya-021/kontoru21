import re
import os

js_files = {
    'config.js': 'C:/Users/Administrator/TimerMvpROYGG/js/config.js',
    'state.js': 'C:/Users/Administrator/TimerMvpROYGG/js/state.js',
    'timer.js': 'C:/Users/Administrator/TimerMvpROYGG/js/timer.js',
    'cloud.js': 'C:/Users/Administrator/TimerMvpROYGG/js/cloud.js',
    'push.js': 'C:/Users/Administrator/TimerMvpROYGG/js/push.js',
    'audio.js': 'C:/Users/Administrator/TimerMvpROYGG/js/audio.js',
    'ui.js': 'C:/Users/Administrator/TimerMvpROYGG/js/ui.js',
    'scan.js': 'C:/Users/Administrator/TimerMvpROYGG/js/scan.js',
    'main.js': 'C:/Users/Administrator/TimerMvpROYGG/js/main.js',
}

# Read all files
contents = {}
for name, path in js_files.items():
    with open(path, 'r', encoding='utf-8') as f:
        contents[name] = f.read()

# Extract exports from each file
exports = {}
for name, content in contents.items():
    exports[name] = set()
    # Named exports: export const/let/function/class name
    for m in re.finditer(r'export\s+(?:const|let|function|class)\s+(\w+)', content):
        exports[name].add(m.group(1))
    # Export default
    for m in re.finditer(r'export\s+default\s+(\w+)', content):
        exports[name].add(m.group(1))
    # Export { name }
    for m in re.finditer(r'export\s+\{([^}]+)\}', content):
        for item in m.group(1).split(','):
            item = item.strip()
            if item:
                exports[name].add(item.split('as')[0].strip())

# Extract imports from each file
imports = {}
for name, content in contents.items():
    imports[name] = {}
    # import { a, b } from './module'
    for m in re.finditer(r'import\s+\{([^}]+)\}\s+from\s+[\'"]([^\'"]+)[\'"]', content):
        module = m.group(2)
        for item in m.group(1).split(','):
            item = item.strip()
            if item:
                imports[name][item.split('as')[0].strip()] = module
    # import name from './module'
    for m in re.finditer(r'import\s+(\w+)\s+from\s+[\'"]([^\'"]+)[\'"]', content):
        imports[name][m.group(1)] = m.group(2)
    # import * as name from './module'
    for m in re.finditer(r'import\s+\*\s+as\s+(\w+)\s+from\s+[\'"]([^\'"]+)[\'"]', content):
        imports[name][m.group(1)] = m.group(2)

# Check for undefined references in each file
print("=== IMPORT AUDIT ===\n")
for name, content in contents.items():
    print(f"--- {name} ---")
    
    # Get all identifiers used in the file (rough heuristic)
    # Find all word-like patterns that could be references
    used = set(re.findall(r'\b([a-zA-Z_$][a-zA-Z0-9_$]*)\b', content))
    
    # Filter to likely references (not keywords, not in strings/comments)
    keywords = {'import', 'export', 'const', 'let', 'var', 'function', 'class', 'if', 'else', 'for', 'while', 'return', 'try', 'catch', 'finally', 'throw', 'new', 'this', 'super', 'await', 'async', 'typeof', 'instanceof', 'in', 'of', 'delete', 'void', 'null', 'undefined', 'true', 'false', 'NaN', 'Infinity', 'Object', 'Array', 'String', 'Number', 'Boolean', 'Date', 'Math', 'JSON', 'Promise', 'Error', 'Map', 'Set', 'console', 'window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'fetch', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'addEventListener', 'removeEventListener', 'querySelector', 'querySelectorAll', 'getElementById', 'createElement', 'appendChild', 'classList', 'style', 'textContent', 'innerHTML', 'value', 'length', 'push', 'pop', 'shift', 'unshift', 'splice', 'slice', 'map', 'filter', 'forEach', 'find', 'findIndex', 'reduce', 'some', 'every', 'includes', 'indexOf', 'join', 'split', 'trim', 'toString', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'Date', 'now', 'getTime', 'setTime', 'toISOString', 'toLocaleString', 'toLocaleTimeString', 'getFullYear', 'getMonth', 'getDate', 'getHours', 'getMinutes', 'getSeconds', 'padStart', 'padEnd', 'startsWith', 'endsWith', 'replace', 'match', 'test', 'exec', 'keys', 'values', 'entries', 'has', 'get', 'set', 'delete', 'clear', 'size', 'then', 'catch', 'finally', 'resolve', 'reject', 'all', 'race', 'allSettled', 'any', 'prototype', 'constructor', 'apply', 'call', 'bind', 'name', 'message', 'stack', 'preventDefault', 'stopPropagation', 'target', 'currentTarget', 'type', 'key', 'code', 'button', 'clientX', 'clientY', 'offsetX', 'offsetY', 'pageX', 'pageY', 'screenX', 'screenY', 'bubbles', 'cancelable', 'defaultPrevented', 'timeStamp', 'isTrusted', 'detail', 'data', 'files', 'items', 'getAsFile', 'type', 'clipboardData', 'preventDefault', 'createObjectURL', 'revokeObjectURL', 'drawImage', 'fillRect', 'fillStyle', 'getContext', 'toDataURL', 'naturalWidth', 'naturalHeight', 'width', 'height', 'onload', 'onerror', 'src', 'alt', 'className', 'dataset', 'id', 'append', 'remove', 'toggle', 'contains', 'add', 'classList', 'style', 'display', 'hidden', 'disabled', 'checked', 'value', 'placeholder', 'maxLength', 'inputMode', 'aria-label', 'role', 'tabIndex', 'focus', 'blur', 'click', 'submit', 'reset', 'closest', 'matches', 'parentElement', 'nextElementSibling', 'previousElementSibling', 'children', 'firstElementChild', 'lastElementChild', 'scrollIntoView', 'getBoundingClientRect', 'postMessage', 'registration', 'active', 'waiting', 'installing', 'pushManager', 'subscribe', 'unsubscribe', 'endpoint', 'getSubscription', 'permission', 'requestPermission', 'showNotification', 'close', 'data', 'tag', 'icon', 'badge', 'vibrate', 'actions', 'requireInteraction', 'renotify', 'timestamp', 'body', 'title', 'openWindow', 'focus', 'matchAll', 'includeUncontrolled', 'claim', 'caches', 'open', 'addAll', 'delete', 'keys', 'match', 'respondWith', 'respond', 'status', 'ok', 'json', 'text', 'blob', 'clone', 'headers', 'method', 'body', 'signal', 'abort', 'controller', 'AbortController', 'AbortSignal', 'performance', 'now', 'JSON', 'parse', 'stringify', 'trim', 'replace', 'split', 'join', 'map', 'filter', 'find', 'forEach', 'reduce', 'some', 'every', 'includes', 'indexOf', 'lastIndexOf', 'push', 'pop', 'shift', 'unshift', 'splice', 'slice', 'sort', 'reverse', 'keys', 'values', 'entries', 'hasOwnProperty', 'propertyIsEnumerable', 'toLocaleString', 'valueOf', 'isPrototypeOf', 'assign', 'keys', 'values', 'entries', 'getOwnPropertyNames', 'getOwnPropertySymbols', 'defineProperty', 'defineProperties', 'getOwnPropertyDescriptor', 'getPrototypeOf', 'setPrototypeOf', 'create', 'freeze', 'seal', 'preventExtensions', 'isFrozen', 'isSealed', 'isExtensible', 'getOwnPropertyDescriptors', 'fromEntries', 'assign', 'values', 'entries', 'name', 'message', 'stack', 'constructor', 'prototype', 'apply', 'call', 'bind', 'toString', 'valueOf', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable'}
    
    # Get locally defined names (exports + local declarations)
    local_names = set(exports[name])
    # Add function parameters, variable declarations, etc. (rough)
    for m in re.finditer(r'(?:const|let|var|function)\s+(\w+)', content):
        local_names.add(m.group(1))
    for m in re.finditer(r'(?:const|let|var)\s+\w+\s*=\s*function\s*\(([^)]*)\)', content):
        for param in m.group(1).split(','):
            param = param.strip()
            if param:
                local_names.add(param.split('=')[0].strip())
    for m in re.finditer(r'function\s+\w+\s*\(([^)]*)\)', content):
        for param in m.group(1).split(','):
            param = param.strip()
            if param:
                local_names.add(param.split('=')[0].strip())
    for m in re.finditer(r'\(([^)]*)\)\s*=>', content):
        for param in m.group(1).split(','):
            param = param.strip()
            if param:
                local_names.add(param.split('=')[0].strip())
    for m in re.finditer(r'for\s+\(?\s*(?:const|let|var)\s+(\w+)', content):
        local_names.add(m.group(1))
    for m in re.finditer(r'\.forEach\s*\(\s*\(\s*(\w+)', content):
        local_names.add(m.group(1))
    for m in re.finditer(r'\.map\s*\(\s*\(\s*(\w+)', content):
        local_names.add(m.group(1))
    for m in re.finditer(r'\.filter\s*\(\s*\(\s*(\w+)', content):
        local_names.add(m.group(1))
    for m in re.finditer(r'catch\s*\(\s*(\w+)', content):
        local_names.add(m.group(1))
    for m in re.finditer(r'\b(\w+)\s*:\s*\w+', content):
        local_names.add(m.group(1))
    
    # Add imported names
    for imp_name in imports[name]:
        local_names.add(imp_name)
    
    # Check for potential undefined references
    # Look for patterns like: identifier(, identifier., identifier[
    potential_refs = set()
    for m in re.finditer(r'\b([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(', content):
        potential_refs.add(m.group(1))
    for m in re.finditer(r'\b([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\.', content):
        potential_refs.add(m.group(1))
    for m in re.finditer(r'\b([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\[', content):
        potential_refs.add(m.group(1))
    for m in re.finditer(r'\b([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=', content):
        potential_refs.add(m.group(1))
    for m in re.finditer(r'return\s+([a-zA-Z_$][a-zA-Z0-9_$]*)', content):
        potential_refs.add(m.group(1))
    for m in re.finditer(r'throw\s+([a-zA-Z_$][a-zA-Z0-9_$]*)', content):
        potential_refs.add(m.group(1))
    for m in re.finditer(r'new\s+([a-zA-Z_$][a-zA-Z0-9_$]*)', content):
        potential_refs.add(m.group(1))
    for m in re.finditer(r'await\s+([a-zA-Z_$][a-zA-Z0-9_$]*)', content):
        potential_refs.add(m.group(1))
    for m in re.finditer(r'typeof\s+([a-zA-Z_$][a-zA-Z0-9_$]*)', content):
        potential_refs.add(m.group(1))
    for m in re.finditer(r'instanceof\s+([a-zA-Z_$][a-zA-Z0-9_$]*)', content):
        potential_refs.add(m.group(1))
    
    undefined = potential_refs - local_names - keywords
    # Filter out common false positives
    false_positives = {'svg', 'viewBox', 'linearGradient', 'stop', 'offset', 'stop-color', 'rect', 'circle', 'ellipse', 'path', 'polygon', 'points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'transform', 'rotate', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'x', 'y', 'width', 'height', 'opacity', 'font-size', 'font-family', 'font-weight', 'text-anchor', 'dominant-baseline', 'alignment-baseline', 'd', 'M', 'L', 'Q', 'C', 'Z', 'H', 'V', 'A', 'T', 'S', 'R'}
    undefined = undefined - false_positives
    
    if undefined:
        print(f"  POTENTIAL UNDEFINED: {sorted(undefined)}")
    else:
        print(f"  OK - no obvious undefined references")
    
    # Check imports
    print(f"  Imports: {imports[name]}")
    print(f"  Exports: {sorted(exports[name])}")
    print()

# Check for circular dependencies
print("\n=== CIRCULAR DEPENDENCY CHECK ===")
for name, imp in imports.items():
    for imported_name, module in imp.items():
        if module.startswith('./'):
            target = module[2:-3] + '.js' if module.endswith('.js') else module[2:] + '.js'
            if target in imports and name in [m for m in imports[target].values()]:
                print(f"  Potential circular: {name} <-> {target}")

print("\n=== DONE ===")