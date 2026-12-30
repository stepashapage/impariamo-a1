/* ============================================================
   Impariamo! — публичная конфигурация Firebase (проект impariamo-a1).
   Эти ключи не секретные: они видны в исходниках любого веб-клиента.
   Доступ к данным защищают правила Firestore (см. firestore.rules):
   каждый пользователь может читать и менять только свой документ
   users/{uid}.

   authDomain — собственный домен сайта, а не impariamo-a1.firebaseapp.com:
   так страницы входа Google (/__/auth/handler и /__/auth/iframe) открываются
   на том же сайте (их проксирует vercel.json), и браузеры с разделением
   хранилища (Chrome и др.) не теряют состояние входа при перенаправлении.
   ============================================================ */
window.IMPARIAMO_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBOlZmHGkIbFrDg128SiyHuBpA739xodyo',
  authDomain: 'impariamo-a1.vercel.app',
  projectId: 'impariamo-a1',
  storageBucket: 'impariamo-a1.firebasestorage.app',
  messagingSenderId: '193277975574',
  appId: '1:193277975574:web:19ce5fef6160b29d45e937'
};
