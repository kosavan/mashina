// Standalone example. Keep the cycle in memory and never submit a record.
const form = document.querySelector("#fill-up");
const reading = form.querySelector("#reading");
const litres = form.querySelector("#litres");
const tank = form.querySelector("#full");
const result = form.querySelector("#result");
const messages = result.dataset;
const locale = document.documentElement.lang;
const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
const economy = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
const kmUnit = locale === "ru" ? "км" : "km";
const fuelUnit = locale === "ru" ? "л" : "L";

let current;
let previous;
let millilitres;

function showReadings() {
  document.querySelector("#current").textContent = number.format(current) + " " + kmUnit;
  document.querySelector("#previous").textContent = number.format(previous) + " " + kmUnit;
}

function showResult(...content) {
  result.replaceChildren(...content);
  result.scrollIntoView({ block: "nearest" });
}

function start() {
  current = previous = 59130;
  millilitres = 0;
  result.replaceChildren();
  showReadings();
}

function normalized(input) {
  return input.value.trim()
    .replace(/[٠-٩]/g, digit => digit.charCodeAt(0) - 0x660)
    .replace(/[۰-۹]/g, digit => digit.charCodeAt(0) - 0x6f0)
    .replace(/[०-९]/g, digit => digit.charCodeAt(0) - 0x966)
    .replace(/[,٫]/, ".");
}

form.addEventListener("reset", start);
form.addEventListener("submit", event => {
  event.preventDefault();
  const km = normalized(reading);
  const fuel = normalized(litres);
  if (!/^\d+$/.test(km) || Number(km) <= current ||
      !/^\d+(\.\d{1,3})?$/.test(fuel) || Number(fuel) <= 0) {
    showResult(messages.invalid);
    return;
  }
  current = Number(km);
  millilitres += Math.round(Number(fuel) * 1000);
  const distance = current - previous;
  const amount = millilitres / 1000;
  const stats = document.createElement("bdi");
  stats.dir = "ltr";
  stats.textContent = number.format(amount) + " " + fuelUnit + " · " + number.format(distance) + " " + kmUnit;
  if (tank.checked) {
    const rate = document.createElement("strong");
    rate.dir = "ltr";
    const value = 100 * amount / distance;
    rate.textContent = (value < 0.01 ? "< " + economy.format(0.01) : economy.format(value)) +
      " " + fuelUnit + "/100 " + kmUnit;
    showResult(messages.complete, stats, messages.consumption, rate);
    previous = current;
    millilitres = 0;
  } else {
    showResult(messages.partial, " ", messages.cycle, stats);
  }
  showReadings();
  reading.value = "";
  litres.value = "";
  tank.checked = true;
});

start();
form.hidden = false;
