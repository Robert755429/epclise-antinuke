'use strict';
// Configurazione di Epclise Anti-Nuke Panel
module.exports = {
  botNumber: '393887347002',                          // numero del bot (pairing code)
  ownerNumbers: ['393887347002', '639758278425'],     // gli unici 2 owner
  ownerLids: [],                                      // eventuali LID degli owner (opzionale)
  prefix: '!',                                        // prefisso comandi
  nukeLimit: 2,                                       // azioni di gruppo che fanno scattare il nuke...
  nukeTime: 2000,                                     // ...entro 2000 ms
  floodLimit: 3,                                      // piu' di 3 messaggi/comandi...
  floodTime: 500                                      // ...entro 500 ms = flood
};
