const tool = document.querySelector("[data-fuel-calculator]");
const distance = tool.querySelector("#fuel-distance");
const litres = tool.querySelector("#fuel-litres");
const units = tool.querySelector("select");
const button = tool.querySelector("button");
const output = tool.querySelector("output");
const format = new Intl.NumberFormat(document.documentElement.lang, {
  maximumFractionDigits: 2,
});

function calculate() {
  const km = distance.valueAsNumber * (units.value === "mi" ? 1.609344 : 1);
  const fuel = litres.valueAsNumber;
  const per100 = (100 * fuel) / km;
  const labels = output.dataset;
  const measures = [
    [per100, labels.litre + "/100 " + labels.km],
    [100 / per100, labels.km + "/" + labels.litre],
    [235.214583 / per100, labels.us],
    [282.480936 / per100, labels.uk],
  ];

  if (
    !(km > 0 && fuel > 0) ||
    measures.some(([value]) => !Number.isFinite(value) || value <= 0)
  ) {
    output.textContent = output.dataset.invalid;
    return;
  }

  output.replaceChildren(
    ...measures.map(([value, unit]) => {
      const metric = document.createElement("bdi");
      metric.dir = "ltr";
      const figure = document.createElement("strong");
      figure.textContent = format.format(value);
      metric.append(figure, " ", unit);
      return metric;
    }),
  );
}

button.hidden = false;
button.addEventListener("click", calculate);
tool.addEventListener("input", () => output.replaceChildren());
calculate();
