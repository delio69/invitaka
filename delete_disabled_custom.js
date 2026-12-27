import fs from 'fs';

let code = fs.readFileSync('src/pages/AdminRSVP.tsx', 'utf8');

// I will just use regex to remove the disabled blocks: {false && ... </DragDropContext>}
code = code.replace(/\{\s*\/\*\s*\w+\s*Custom\s*Sections\s*\(Disabled\)\s*\*\/\s*\}\s*\{false && settings\.\w+CustomSections[\s\S]*?<\/DragDropContext>\s*\}\s*\n/g, '');

// Also looking in AdminRSVP.tsx for any lingering custom sections blocks
// Wait, the regex might be tricky if it has nested {}, but /[\s\S]*?<\/DragDropContext>/ should stop at the first matching close tag.

fs.writeFileSync('src/pages/AdminRSVP.tsx', code);
