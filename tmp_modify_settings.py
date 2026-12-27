import os

with open('src/pages/WebsiteSettings.tsx', 'r') as f:
    content = f.read()

# 1. Desktop Row properties
c1 = content.replace('''                            <tr 
                              key={rsvp.id} 
                              className={`transition-colors border-b border-slate-100/60 relative ${
                                isHoveredGroup 
                                  ? `${groupColors.bg} bg-opacity-40` 
                                  : 'hover:bg-slate-50/20'
                              }`}
                              onMouseEnter={() => hasGroup && setHoveredGroupName(rsvp.group)}
                              onMouseLeave={() => setHoveredGroupName(null)}
                            >''', '''                            <tr 
                              key={rsvp.id} 
                              className="hover:bg-slate-50/20 transition-colors border-b border-slate-100/60"
                            >''')

# 2. Checkbox TD
c2 = c1.replace('''                              <td className="p-3 px-4 text-center relative">
                                {hasGroup && (isSameGroupAsPrev || isSameGroupAsNext) && (
                                  <div 
                                    className="absolute left-0 top-0 bottom-0 w-[4px] transition-all"
                                    style={{
                                      backgroundColor: groupColors.rawHex,
                                      borderTopLeftRadius: !isSameGroupAsPrev ? '4px' : '0px',
                                      borderBottomLeftRadius: !isSameGroupAsNext ? '4px' : '0px',
                                    }}
                                  />
                                )}
                                <input 
                                  type="checkbox"
                                  className="accent-slate-900 rounded-sm cursor-pointer"
                                  checked={selectedGuests.includes(rsvp.id)}
                                  onChange={(e) => setSelectedGuests(prev => e.target.checked ? [...prev, rsvp.id] : prev.filter(id => id !== rsvp.id))}
                                />
                              </td>''', '''                              <td className="p-3 px-4 text-center">
                                <input 
                                  type="checkbox"
                                  className="accent-slate-900 rounded-sm cursor-pointer"
                                  checked={selectedGuests.includes(rsvp.id)}
                                  onChange={(e) => setSelectedGuests(prev => e.target.checked ? [...prev, rsvp.id] : prev.filter(id => id !== rsvp.id))}
                                />
                              </td>''')

# 3. Avatar desktop thread and styling
c3 = c2.replace('''                                    <div className="relative inline-flex items-center justify-center shrink-0 w-8 h-8">
                                      {/* Thread Line Behind */}
                                      {hasGroup && (isSameGroupAsPrev || isSameGroupAsNext) && (
                                        <div 
                                          className={`absolute left-1/2 -translate-x-1/2 w-0.5 pointer-events-none`}
                                          style={{
                                            backgroundColor: groupColors.rawHex,
                                            opacity: 0.4,
                                            top: !isSameGroupAsPrev ? '50%' : '0px',
                                            bottom: !isSameGroupAsNext ? '50%' : '0px',
                                            height: !isSameGroupAsPrev ? '50%' : (!isSameGroupAsNext ? '50%' : '100%'),
                                            zIndex: 0
                                          }}
                                        />
                                      )}
                                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold select-none relative z-10 transition-all duration-200 ${
                                        hasGroup 
                                          ? `${groupColors.bg} ${groupColors.text} border border-dashed ${groupColors.border} shadow-xs` 
                                          : getAvatarBg(rsvp.name)
                                      }`}>
                                        {getInitials(rsvp.name)}
                                      </div>
                                    </div>''', '''                                    <div className="relative inline-flex items-center justify-center shrink-0 w-8 h-8">
                                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold select-none ${getAvatarBg(rsvp.name)}`}>
                                        {getInitials(rsvp.name)}
                                      </div>
                                    </div>''')

# 4. Group tag in desktop row under name
c4 = c3.replace('''                                        {hasGroup && (
                                          <span className={`inline-block text-[8px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded ${groupColors.bg} ${groupColors.text} mt-1 w-fit border border-dashed ${groupColors.border}`}>
                                            {rsvp.group}
                                          </span>
                                        )}''', '')

# 5. TD for Group dropdown column in desktop row
c5 = c4.replace('''                              {/* 3. GROUP / TAG */}
                              <td className="p-3 px-4">
                                {editingGuestId === rsvp.id ? (
                                  <input 
                                    value={rsvp.group || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setRsvps(prev => prev.map(r => r.id === rsvp.id ? { ...r, group: val } : r));
                                    }}
                                    placeholder="e.g. Bride's Family"
                                    className="bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs text-slate-800 focus:border-slate-800 outline-none w-full max-w-[130px]"
                                  />
                                ) : (
                                  <select
                                    value={rsvp.group || ''}
                                    onChange={(e) => handleGroupInline(rsvp.id, e.target.value)}
                                    className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-semibold rounded-lg px-2 py-1 outline-none transition-colors cursor-pointer max-w-[130px] truncate"
                                  >
                                    <option value="">No Group</option>
                                    <option value="Bride's Family">Bride's Family</option>
                                    <option value="Bride's Friends">Bride's Friends</option>
                                    <option value="Groom's Family">Groom's Family</option>
                                    <option value="Groom's Friends">Groom's Friends</option>
                                    <option value="Entourage / Bridal Party">Entourage / Bridal Party</option>
                                    <option value="VIP Guests">VIP Guests</option>
                                    <option value="Colleagues">Colleagues</option>
                                    {rsvp.group && !["Bride's Family", "Bride's Friends", "Groom's Family", "Groom's Friends", "Entourage / Bridal Party", "VIP Guests", "Colleagues"].includes(rsvp.group) && (
                                      <option value={rsvp.group}>{rsvp.group}</option>
                                    )}
                                  </select>
                                )}
                              </td>
''', '')

# 6. Mobile container
c6 = c5.replace('''                          <div 
                            key={rsvp.id} 
                            className={`p-5 space-y-4 transition-colors relative ${
                              isHoveredGroup ? `${groupColors.bg} bg-opacity-30` : ''
                            }`}
                            onMouseEnter={() => hasGroup && setHoveredGroupName(rsvp.group)}
                            onMouseLeave={() => setHoveredGroupName(null)}
                          >
                            {hasGroup && (isSameGroupAsPrev || isSameGroupAsNext) && (
                              <div 
                                className="absolute left-0 top-0 bottom-0 w-[4px] transition-all"
                                style={{
                                  backgroundColor: groupColors.rawHex,
                                }}
                              />
                            )}''', '''                          <div 
                            key={rsvp.id} 
                            className="p-5 space-y-4 bg-white"
                          >''')

# 7. Mobile avatar thread and design
c7 = c6.replace('''                                  <div className="relative inline-flex items-center justify-center shrink-0 w-11 h-11">
                                    {/* Thread Line Behind */}
                                    {hasGroup && (isSameGroupAsPrev || isSameGroupAsNext) && (
                                      <div 
                                        className={`absolute left-1/2 -translate-x-1/2 w-0.5 pointer-events-none`}
                                        style={{
                                          backgroundColor: groupColors.rawHex,
                                          opacity: 0.4,
                                          top: !isSameGroupAsPrev ? '50%' : '0px',
                                          bottom: !isSameGroupAsNext ? '50%' : '0px',
                                          height: !isSameGroupAsPrev ? '50%' : (!isSameGroupAsNext ? '50%' : '100%'),
                                          zIndex: 0
                                        }}
                                      />
                                    )}
                                    <div className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-xs relative z-10 transition-all duration-200 ${
                                      hasGroup 
                                        ? `${groupColors.bg} ${groupColors.text} border border-dashed ${groupColors.border} shadow-xs` 
                                        : getAvatarBg(rsvp.name)
                                    }`}>
                                      {getInitials(rsvp.name)}
                                    </div>
                                  </div>''', '''                                  <div className="relative inline-flex items-center justify-center shrink-0 w-11 h-11">
                                    <div className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-xs ${getAvatarBg(rsvp.name)}`}>
                                      {getInitials(rsvp.name)}
                                    </div>
                                  </div>''')

# 8. Mobile group span label under guest name
c8 = c7.replace('''                                        {hasGroup && (
                                          <span className={`inline-block text-[8px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded ${groupColors.bg} ${groupColors.text} mt-0.5 w-fit border border-dashed ${groupColors.border}`}>
                                            {rsvp.group}
                                          </span>
                                        )}''', '')

with open('src/pages/WebsiteSettings.tsx', 'w') as f:
    f.write(c8)

print('Successfully modified WebsiteSettings.tsx!')
