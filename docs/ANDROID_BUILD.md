# Build Android (APK)

O identificador do app é `br.com.taxigestor.app`. Ele **não pode mudar**, senão o Android trata cada versão como um app diferente e os dados não passam para a nova instalação.

## Opção A: EAS Build (recomendada, plano gratuito)

```powershell
npm install -g eas-cli
eas login                      # conta Expo gratuita
eas init                       # liga o projeto à sua conta (uma vez)
npm run build:apk              # perfil "preview": gera um APK instalável
```

- No primeiro build, o EAS cria e guarda a **chave de assinatura**. Use sempre a mesma conta: é ela que permite atualizar o app sem desinstalar.
- Ao terminar, o EAS mostra um link e um QR code para baixar o APK.

Perfis em `eas.json`:

- `development`: APK com o dev client, para testar com `npx expo start`. Voz, GPS e biometria funcionam.
- `preview`: APK de uso diário.
- `production`: APK final.

## Opção B: build local (sem EAS na nuvem)

Requisitos: Android Studio (SDK 35 ou mais novo), JDK 17 e as variáveis `ANDROID_HOME` e `JAVA_HOME`.

```powershell
npx expo prebuild -p android
cd android
./gradlew assembleRelease
```

O APK sai em `android/app/build/outputs/apk/release/`. Para assinar, gere uma keystore própria (`keytool -genkeypair ...`), configure-a no `android/app/build.gradle` e **guarde a keystore fora do repositório**. Sem a mesma keystore não dá para atualizar o app instalado.

Alternativa: `npm run build:apk:local` (EAS local), que roda o build no seu computador usando a chave guardada no EAS.

## Instalar no celular do motorista

1. Envie o APK para o celular (link do EAS, WhatsApp ou cabo).
2. Permita a instalação: Configurações → Segurança → **Instalar apps desconhecidos**.
3. Abra o APK e instale.

## Atualizar para uma versão nova

1. **Faça um backup antes** (Mais → Backup).
2. Aumente `version` e `android.versionCode` no `app.json`.
3. Gere o APK com a **mesma chave** e instale por cima, sem desinstalar. O banco é preservado e as migrações rodam sozinhas.

## Ambiente deste projeto

A máquina de desenvolvimento não tem Java nem Android SDK, por isso os APKs são gerados pela opção A. O projeto está ligado a `@nillocoelho/taxi-gestor` no EAS, e a chave de assinatura está guardada lá: use sempre essa conta para gerar novas versões.
