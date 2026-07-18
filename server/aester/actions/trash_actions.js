export async function sendToTrash() {
  const error = new Error('Enviar a la papelera esta desactivado hasta integrar una libreria de reciclaje segura.');
  error.code = 'TRASH_DISABLED';
  throw error;
}
