// Conta ao AI Bridge o que o OpenCode está fazendo. Carregado só nas conversas abertas por ele.
import {writeFileSync} from 'node:fs';

const ocupadas = new Set();
const contar = estado => {
    try {
        writeFileSync(process.env.WIDGET_IA_RECADO, estado);
    } catch {
        // Sem o AI Bridge por perto, não há a quem contar.
    }
};

export const AiBridge = async () => ({
    event: async ({event}) => {
        const id = event.properties?.sessionID;
        if (event.type === 'session.status' && event.properties.status?.type !== 'idle') {
            ocupadas.add(id);
            contar('pensando');
        } else if (event.type === 'session.idle' && ocupadas.delete(id) && !ocupadas.size) {
            contar('parada');  // só quando a conversa e as ajudantes dela terminaram
        } else if (event.type === 'permission.asked' || event.type === 'question.asked') {
            contar('esperando');
        } else if (event.type === 'permission.replied' || event.type === 'question.replied') {
            contar('pensando');
        }
    },
});
