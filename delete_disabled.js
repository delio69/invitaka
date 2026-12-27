import fs from 'fs';
let code = fs.readFileSync('src/pages/AdminRSVP.tsx', 'utf8');

const regexes = [
  /\{\/\*\s*Ceremony Custom Sections \(Disabled\)\s*\*\/\}[\s\S]*?<\/DragDropContext>\s*<\/div>\s*\)\}/g,
  /\{\/\*\s*Story Custom Sections \(Disabled\)\s*\*\/\}[\s\S]*?<\/DragDropContext>\s*<\/div>\s*\)\}/g,
  /\{\/\*\s*Party Custom Sections \(Disabled\)\s*\*\/\}[\s\S]*?<\/DragDropContext>\s*<\/div>\s*\)\}/g,
  /\{\/\*\s*Attire Custom Sections \(Disabled\)\s*\*\/\}[\s\S]*?<\/DragDropContext>\s*<\/div>\s*\)\}/g,
  /\{\/\*\s*Gifts Custom Sections \(Disabled\)\s*\*\/\}[\s\S]*?<\/DragDropContext>\s*<\/div>\s*\)\}/g,
  /\{\/\*\s*FAQs Custom Sections \(Disabled\)\s*\*\/\}[\s\S]*?<\/DragDropContext>\s*<\/div>\s*\)\}/g,
  /\{\/\*\s*RSVP Custom Sections \(Disabled\)\s*\*\/\}[\s\S]*?<\/DragDropContext>\s*<\/div>\s*\)\}/g,
];

for (const r of regexes) {
  code = code.replace(r, '');
}

fs.writeFileSync('src/pages/AdminRSVP.tsx', code);
