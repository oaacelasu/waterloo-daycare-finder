import { sendMail } from "./mailer";

sendMail({
  to: "daniela.sabogal.nieto@gmail.com",
  subject: "Prueba - Daycare Finder funcionando",
  text: "Hola Daniela,\n\nEste es un correo de prueba enviado automáticamente desde daycare.acelas.sabogal@gmail.com a través del sistema Daycare Finder.\n\nSi recibes este mensaje, el envío automático está funcionando correctamente. Pronto llegaran las solicitudes a guarderías.\n\nSaludos,\nDaycare Finder",
})
  .then(() => console.log("Correo enviado ✓"))
  .catch(console.error);
