"use client";
import { useState } from "react";

const CATEGORIES: { icon: string; name: string; emojis: string }[] = [
  { icon: "😀", name: "Smileys", emojis: "😀 😃 😄 😁 😆 😅 😂 🤣 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 🤗 🤔 🤨 😐 😑 😶 🙄 😏 😴 😌 😎 🤓 🥳 😢 😭 😤 😡 🥺 😱 😳 🤯 😬 🤤" },
  { icon: "👍", name: "People", emojis: "👍 👎 👌 ✌️ 🤞 🤟 🤘 👏 🙌 🙏 💪 👋 🤝 ✋ 🖐️ 👀 🧠 🫶 🤷 🤦 🙋 💃 🕺 🚶 🏃 👨‍💻 👩‍💻 🧑‍🎨" },
  { icon: "🐶", name: "Nature", emojis: "🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦆 🦉 🐢 🐙 🦋 🐝 🌸 🌼 🌻 🌲 🌴 🌵 🍀 🌈 ⭐ 🌙 ☀️ ⛅ 🔥 💧 ❄️" },
  { icon: "🍕", name: "Food", emojis: "🍎 🍌 🍇 🍓 🍒 🍑 🥭 🍍 🥑 🍅 🌽 🥕 🍞 🧀 🍳 🥞 🍔 🍟 🍕 🌭 🌮 🌯 🍜 🍝 🍣 🍦 🍩 🍪 🎂 🍫 🍿 ☕ 🍵 🍺 🍷 🥤" },
  { icon: "⚽", name: "Activity", emojis: "⚽ 🏀 🏈 ⚾ 🎾 🏐 🏓 🥊 🎯 🎮 🎲 🎸 🎹 🎧 🎤 🎬 🎨 🏆 🥇 🚴 🏊 ⛷️ 🏄 🥾 🧗 ♟️" },
  { icon: "🚗", name: "Travel", emojis: "🚗 🚕 🚌 🚎 🚓 🚑 🚒 🚲 🛵 🏍️ ✈️ 🚀 🚁 🚢 🚂 🏠 🏢 🏫 🏥 🏖️ 🏔️ 🗽 🗼 🌍 🧭 ⛺" },
  { icon: "💡", name: "Objects", emojis: "📱 💻 ⌨️ 🖥️ 📷 🔋 💡 🔒 🔑 📌 📎 ✏️ 📚 📝 📅 📦 🎁 💰 💳 ⏰ 🔔 📣 🧪 🔧 🛠️" },
  { icon: "❤️", name: "Symbols", emojis: "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ❣️ 💕 💖 💯 ✅ ❌ ⚠️ ❓ ❗ ➕ ➖ ✔️ ♻️ 🔴 🟢 🔵 ⭐ ✨ 🎉 🎊" },
];

export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const [cat, setCat] = useState(0);
  const list = CATEGORIES[cat].emojis.split(" ");
  return (
    <div className="w-[min(340px,calc(100vw-2rem))] animate-pop overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
      <div className="flex border-b border-line px-1">
        {CATEGORIES.map((c, i) => (
          <button key={c.name} title={c.name} onClick={() => setCat(i)}
            className={`flex-1 border-b-2 py-2 text-lg transition-colors ${i === cat ? "border-signal" : "border-transparent opacity-60 hover:opacity-100"}`}>{c.icon}</button>
        ))}
      </div>
      <p className="px-3 pt-2 text-xs font-semibold uppercase tracking-wide text-ink-3">{CATEGORIES[cat].name}</p>
      <div className="grid max-h-56 grid-cols-8 gap-0.5 overflow-y-auto p-2">
        {list.map((e) => (
          <button key={e} onClick={() => onPick(e)} className="flex h-9 items-center justify-center rounded-lg text-[22px] transition hover:scale-110 hover:bg-hover">{e}</button>
        ))}
      </div>
    </div>
  );
}

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
