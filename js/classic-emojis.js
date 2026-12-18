/* Emojis classiques de PulseChat — caractères Unicode natifs */
(() => {
  const groups = [
    {name:'Visages',items:'😀 😃 😄 😁 😆 😅 😂 🤣 🥲 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😜 🤪 😝 🤗 🤭 🫢 🫣 🤫 🤔 🫡 🤐 🤨 😐 😑 😶 🫥 😏 😒 🙄 😬 🤥 😔 😪 🤤 😴 🥱 😷 🤒 🤕 🤢 🤮 🤧 🥵 🥶 🥴 😵 🤯 🤠 🥳 🥸 😎 🤓 🧐 😕 🫤 😟 🙁 ☹️ 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👹 👺 👻 👽 👾 🤖'.split(' ')},
    {name:'Amour',items:'❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 🫶 💋 💌 💑 💏 🥰 😍 😘'.split(' ')},
    {name:'Gestes',items:'👋 🤚 🖐️ ✋ 🖖 🫱 🫲 🫳 🫴 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 🖕 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🙏 ✍️ 💅 💪 🦾 🦿 🦵 🦶'.split(' ')},
    {name:'Animaux',items:'🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐻‍❄️ 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🐤 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🪱 🦋 🐌 🐞 🐜 🪰 🪲 🕷️ 🦂 🐢 🐍 🦎 🐙 🦑 🦀 🐠 🐟 🐬 🐳 🦈'.split(' ')},
    {name:'Nature',items:'🌸 💐 🌷 🌹 🥀 🌺 🌻 🌼 🌵 🌲 🌳 🌴 🌱 🌿 ☘️ 🍀 🍁 🍂 🍃 🌾 🌍 🌎 🌏 🌕 🌖 🌗 🌘 🌑 🌒 🌓 🌔 🌙 ⭐ 🌟 ✨ ⚡ 🔥 ☀️ 🌤️ ⛅ 🌧️ ⛈️ 🌩️ ❄️ ☃️ 🌈 ☔ 💧 🌊'.split(' ')},
    {name:'Nourriture',items:'🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🍆 🥔 🥕 🌽 🌶️ 🥒 🥬 🥦 🧄 🧅 🍄 🥜 🍞 🥐 🥨 🧀 🍳 🥞 🧇 🥓 🍗 🍖 🌭 🍔 🍟 🍕 🥪 🌮 🌯 🥗 🍝 🍜 🍲 🍛 🍣 🍱 🥟 🍤 🍙 🍚 🍦 🍧 🍨 🍩 🍪 🎂 🍰 🧁 🍫 🍬 🍭 ☕ 🧃 🥤'.split(' ')},
    {name:'Objets',items:'⌚ 📱 💻 ⌨️ 🖥️ 🖨️ 🖱️ 💾 💿 📷 📸 🎥 📹 📺 📻 🎙️ 🎚️ 🎛️ 🧭 ⏰ ⌛ 📡 🔋 🔌 💡 🔦 🕯️ 📔 📕 📖 📚 📎 ✂️ 🔒 🔑 🛠️ ⚙️ 🧰 🎁 💎 💰 💳 🏆 🥇 🏅 🎖️'.split(' ')},
    {name:'Voyage',items:'🚗 🚕 🚙 🚌 🚎 🏎️ 🚓 🚑 🚒 🚐 🚚 🚛 🚜 🛵 🏍️ 🚲 🛴 🚂 🚆 🚇 🚊 ✈️ 🛫 🛬 🚀 🛸 🚁 ⛵ 🚤 🛳️ 🚢 🗺️ 🧳 🏖️ 🏝️ 🏕️ 🏠 🏡 🏙️ 🌆 🌃 🏰 🗼 🗽 🗻'.split(' ')},
    {name:'Symboles',items:'❤️‍🔥 💯 💢 💥 💫 💦 💨 🕳️ 💬 👁️‍🗨️ 🗨️ 🗯️ ♠️ ♥️ ♦️ ♣️ 🃏 🎴 🔔 🔕 ♻️ ⚠️ 🚫 ⛔ ✅ ☑️ ✔️ ❌ ❎ ➕ ➖ ➗ ✖️ ♾️ 💲 ™️ ©️ ®️ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟤 🔺 🔻 🔷 🔶'.split(' ')}
  ];
  const grid=document.getElementById('classic-emojis-grid');
  if(!grid)return;
  const search=document.createElement('input');
  search.type='search'; search.id='classic-emoji-search'; search.placeholder='Rechercher un emoji…'; search.setAttribute('aria-label','Rechercher un emoji');
  search.className='classic-emoji-search';
  const nav=document.createElement('nav'); nav.className='classic-emoji-categories'; nav.setAttribute('aria-label','Catégories d’emojis');
  const render=()=>{const q=search.value.trim().toLowerCase();grid.innerHTML='';groups.filter(g=>!q||g.name.toLowerCase().includes(q)||g.items.some(x=>x.includes(q))).forEach(g=>{const section=document.createElement('section');section.className='classic-emoji-group';const title=document.createElement('h4');title.textContent=g.name;section.appendChild(title);const row=document.createElement('div');row.className='classic-emoji-row';g.items.filter(x=>!q||g.name.toLowerCase().includes(q)||x.includes(q)).forEach(x=>{const b=document.createElement('button');b.type='button';b.className='classic-emoji-btn';b.textContent=x;b.title='Insérer '+x;b.setAttribute('aria-label','Insérer '+x);b.onclick=()=>{const input=document.getElementById('message-input');if(!input)return;const a=input.selectionStart??input.value.length,z=input.selectionEnd??a;input.value=input.value.slice(0,a)+x+input.value.slice(z);input.focus();input.setSelectionRange(a+x.length,a+x.length);input.dispatchEvent(new Event('input',{bubbles:true}));};row.appendChild(b);});section.appendChild(row);grid.appendChild(section);});};
  nav.innerHTML=groups.map((g,i)=>'<button type="button" data-classic-category="'+i+'">'+g.name+'</button>').join('');
  const panel=document.getElementById('expr-panel-emojis');panel.insertBefore(nav,grid);panel.insertBefore(search,nav);
  nav.querySelectorAll('button').forEach(b=>b.onclick=()=>{search.value='';const g=groups[Number(b.dataset.classicCategory)];grid.innerHTML='';const section=document.createElement('section');section.className='classic-emoji-group';const title=document.createElement('h4');title.textContent=g.name;section.appendChild(title);const row=document.createElement('div');row.className='classic-emoji-row';g.items.forEach(x=>{const el=document.createElement('button');el.type='button';el.className='classic-emoji-btn';el.textContent=x;el.title='Insérer '+x;el.onclick=()=>{const input=document.getElementById('message-input');if(!input)return;const a=input.selectionStart??input.value.length,z=input.selectionEnd??a;input.value=input.value.slice(0, a)+x+input.value.slice(z);input.focus();input.setSelectionRange(a+x.length,a+x.length);input.dispatchEvent(new Event('input',{bubbles:true}));};row.appendChild(el);});section.appendChild(row);grid.appendChild(section);});
  search.addEventListener('input',render);render();
})();