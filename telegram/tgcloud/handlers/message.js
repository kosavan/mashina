import { api } from "sdk";
import { botUsername } from "../lib/bot.js";

export default async function (message) {
  if (
    message.chat.type !== "private" ||
    !/^\/start(?:@[\w]+)?(?:\s|$)/i.test(message.text ?? "")
  )
    return;
  const username = await botUsername();
  const ru = /^ru(?:-|$)/i.test(message.from?.language_code ?? "ru");
  await api.sendMessage({
    chat_id: message.chat.id,
    text: ru
      ? "Ваш демогараж MASHINA уже готов. Выберите Volvo XC60 или Porsche 911, добавьте заправку и посмотрите, как изменятся расходы. Все данные вымышлены. Гараж можно сбросить в любой момент."
      : "Your MASHINA demo garage is ready. Pick the Volvo XC60 or Porsche 911, add a fill-up and see how your costs change. The records are fictional. You can reset the garage anytime.",
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: ru ? "Открыть демогараж" : "Open demo garage",
            url: `https://t.me/${username}?startapp`,
          },
        ],
      ],
    },
  });
}
