// Service worker: recoge el texto seleccionado y abre el panel lateral.

const MENU_ID = 'tamiz-analizar';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: 'Analizar con Tamiz',
    contexts: ['selection'],
  });
  // Clic en el icono de la extensión = abrir el panel.
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

// Lee la selección real de la página (conserva saltos de línea, a diferencia
// de info.selectionText). Si falla (páginas protegidas), devuelve ''.
async function leerSeleccion(tabId) {
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => window.getSelection()?.toString() || '',
    });
    return res?.result || '';
  } catch {
    return '';
  }
}

async function enviarSeleccion(texto, tab) {
  const limpio = (texto || '').trim();
  if (!limpio) return;
  await chrome.storage.session.set({
    seleccion: {
      id: crypto.randomUUID(),
      texto: limpio,
      url: tab?.url || '',
      titulo: tab?.title || '',
      fecha: new Date().toISOString(),
    },
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab) return;
  // sidePanel.open debe llamarse dentro del gesto del usuario: antes de cualquier await.
  chrome.sidePanel.open({ windowId: tab.windowId });
  const texto = (await leerSeleccion(tab.id)) || info.selectionText;
  await enviarSeleccion(texto, tab);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'analizar-seleccion' || !tab) return;
  chrome.sidePanel.open({ windowId: tab.windowId });
  const texto = await leerSeleccion(tab.id);
  await enviarSeleccion(texto, tab);
});
