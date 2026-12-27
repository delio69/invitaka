const fs = require('fs');

let content = fs.readFileSync('src/pages/AdminRSVP.tsx', 'utf-8');

// The file has 10 sections with: {settings.homeCustomSections.map...
// Inside each section, there are references to `sectionName + 'CustomSections'`.
// Let's replace them properly.

const sectionNames = ['home', 'ceremony', 'party', 'attire', 'gifts', 'faqs', 'rsvp', 'story', 'buddies', 'parallax'];

for (const name of sectionNames) {
  // We need to replace `sectionName + 'CustomSections'` with `"${name}CustomSections"` 
  // but only inside that section's code. A simple way:
  // find the range of each section and replace.
  
  // Or simpler: replace all `sectionName + 'CustomSections'` with `'${name}CustomSections'`
  // but we don't know which one belongs to which. 
}

// Actually, let's use a regex that captures the section name from the map header:
content = content.replace(/\{settings\.([a-zA-Z]+)CustomSections\.map\([\s\S]*?className="flex gap-2"[\s\S]*?<\/div>[\s\S]*?<\/div>[\s\S]*?<\/div>\r?\n\s*\}\)/g, (match, secName) => {
   // Replace `sectionName + 'CustomSections'` with `"${secName}CustomSections"` 
   // Replace `[sectionName + 'CustomSections' as keyof typeof settings]` with `['${secName}CustomSections']`
   return match.replace(/sectionName \+ 'CustomSections' as keyof typeof settings/g, '"' + secName + 'CustomSections"' )
               .replace(/\[sectionName \+ 'CustomSections'\]/g, '["' + secName + 'CustomSections"]');
});

fs.writeFileSync('src/pages/AdminRSVP.tsx', content);
