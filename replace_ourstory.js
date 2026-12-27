import fs from 'fs';
let code = fs.readFileSync('src/pages/OurStory.tsx', 'utf8');

const targetStart = '{/* Page Navigation */}';
const targetEnd = '<AnimatePresence>';

let startIndex = code.indexOf(targetStart);
let endIndex = code.indexOf(targetEnd);

const replacement = `{/* Page Navigation */}
      <div className="fixed right-6 top-1/2 -translate-y-1/2 hidden lg:flex flex-col gap-4 z-40">
        {sections.map((section) => (
          <button
            key={section.id}
            onClick={() => scrollToSection(section.id)}
            className="group relative flex items-center justify-end"
          >
            <span className="absolute right-8 text-[10px] uppercase tracking-widest text-slate-400 group-hover:text-white opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pr-2">
              {section.label}
            </span>
            <div className={\`w-2 h-2 rounded-full border transition-colors \${activeSection === section.id ? 'border-slate-900 bg-slate-900' : 'border-slate-300 group-hover:text-black group-hover:bg-slate-300 bg-white/50'}\`} />
          </button>
        ))}
      </div>

      {(settings.storyOrder || ['story', 'buddies', 'parallax']).map((sectionKey: string, index: number) => {
        if (sectionKey === 'story') {
          return (
            <div id="start" key="start">
              <ParallaxSection 
                image={settings.storyHeroImage} 
                title={settings.storyTitle || "Our Story"}
                height="100vh"
              />
              <section className="bg-white py-[10%] px-6">
                <div className="max-w-5xl mx-auto px-12 md:px-48">
                  <div className={\`flex flex-col \${settings.firstChapterImage ? "md:flex-row items-center gap-12 md:gap-24" : "items-center text-center max-w-4xl mx-auto"}\`}>
                    {settings.firstChapterImage && (
                      <div className="flex-1 w-full order-2 md:order-1 max-w-xl mx-auto">
                        <motion.img 
                          initial={{ opacity: 0, scale: 0.9 }}
                          whileInView={{ opacity: 1, scale: 1 }}
                          viewport={{ once: true }}
                          src={settings.firstChapterImage}
                          className="w-full aspect-[3/2] object-cover shadow-xl rounded-sm"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                    )}
                    <div className={\`flex-1 space-y-6 order-1 md:order-2 \${settings.firstChapterImage ? "text-center md:text-left" : "text-center w-full"}\`}>
                      <h3 className="font-serif text-4xl md:text-5xl text-slate-900 pb-4 inline-block">{settings.storyHeader || "They met in college… sort of."}</h3>
                      <p className="text-slate-600 font-normal leading-relaxed whitespace-pre-wrap">
                        {loading ? "Loading story..." : settings.ourStory}
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          );
        }
        if (sectionKey === 'buddies') {
          return (
            <div id="buddies" key="buddies">
              <ParallaxSection 
                image={settings.buddiesImage || "https://images.unsplash.com/photo-1520854221256-17451cc331bf?auto=format&fit=crop&q=80&w=2070"} 
                title={settings.buddiesTitle || "Buddies & Crime"}
                height="100vh"
              />
              <div className="bg-white w-full py-16 px-[5%]">
                <div className="max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
                  {buddiesGallery.map((imgUrl: string, i: number) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.5, delay: (document.documentElement.clientWidth > 768 ? (i % 4) * 0.1 : 0) }}
                      className="overflow-hidden shadow-sm group relative aspect-[4/5] cursor-pointer"
                      onClick={() => setSelectedGalleryIndex(i)}
                    >
                      <img 
                        src={imgUrl} 
                        alt={\`Buddies \${i + 1}\`} 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-in-out block"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <div className="w-10 h-10 rounded-full border border-white flex items-center justify-center text-white bg-white/10 backdrop-blur-sm">
                          <Maximize2 size={20} />
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>
          );
        }
        if (sectionKey === 'parallax') {
          return (
            <React.Fragment key="parallax">
              <div id="proposed">
                <ParallaxSection 
                  image={settings.proposedImage} 
                  title={settings.proposedTitle || "He Proposed"}
                  height="100vh"
                />
              </div>

              <div id="yes">
                <ParallaxSection 
                  image={settings.sheSaidYesImage} 
                  title={settings.yesTitle || "She Said Yes"}
                  height="100vh"
                />
              </div>
            </React.Fragment>
          );
        }
        return null;
      })}

      `;

code = code.substring(0, startIndex) + replacement + code.substring(endIndex);
fs.writeFileSync('src/pages/OurStory.tsx', code);
