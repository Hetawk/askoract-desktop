<script setup lang="ts">
import JsBarcode from "jsbarcode";
import qrcode from "qrcode-generator";
import { computed, onMounted, ref, watch } from "vue";

/**
 * QR code and Code 128 barcode for a visit. Both hold only the opaque visit
 * token: never a name, a number or a document.
 */
const props = withDefaults(defineProps<{ token: string; qrSize?: number }>(), { qrSize: 160 });
const barcode = ref<SVGSVGElement | null>(null);

const qrPath = computed(() => {
  const qr = qrcode(0, "M");
  qr.addData(props.token);
  qr.make();
  const count = qr.getModuleCount();
  let path = "";
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  return { path, count };
});

function drawBarcode() {
  if (!barcode.value) return;
  try {
    JsBarcode(barcode.value, props.token, {
      format: "CODE128",
      displayValue: false,
      margin: 0,
      height: 48,
      width: 1.4,
    });
  } catch {
    barcode.value.innerHTML = "";
  }
}
onMounted(drawBarcode);
watch(() => props.token, drawBarcode);
</script>

<template>
  <div class="flex flex-col items-center gap-3" data-testid="visit-codes">
    <svg
      :width="qrSize"
      :height="qrSize"
      :viewBox="`-2 -2 ${qrPath.count + 4} ${qrPath.count + 4}`"
      shape-rendering="crispEdges"
      role="img"
      aria-label="QR"
      data-testid="visit-qr"
    >
      <rect x="-2" y="-2" :width="qrPath.count + 4" :height="qrPath.count + 4" fill="#fff" />
      <path :d="qrPath.path" fill="#000" />
    </svg>
    <svg ref="barcode" class="max-w-full" role="img" aria-label="Barcode" data-testid="visit-barcode" />
  </div>
</template>
