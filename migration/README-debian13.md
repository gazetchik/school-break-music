# Установка на Debian 13 VM

Цель: проект физически лежит на VM в `/opt/school-break-music`, запускается как `systemd`-служба и открывается с любого браузера в школьной сети.

## 1. Скопировать проект на VM

На Windows в папке `C:\dev\migration\school-break-music` лежит готовая копия проекта.

Скопируйте ее на Debian VM любым удобным способом, например через `scp`:

```powershell
scp -r C:\dev\migration\school-break-music user@VM_IP:/tmp/school-break-music
```

На VM выполните:

```bash
sudo mkdir -p /opt/school-break-music
sudo cp -a /tmp/school-break-music/. /opt/school-break-music/
```

## 2. Установить Node.js

Если Node.js уже установлен:

```bash
node --version
```

Если не установлен, поставьте пакет из репозитория Debian:

```bash
sudo apt update
sudo apt install -y nodejs npm
```

Проект не использует внешние npm-пакеты, поэтому `npm install` не нужен.

## 3. Создать пользователя сервиса

```bash
sudo useradd --system --home /opt/school-break-music --shell /usr/sbin/nologin schoolmusic
sudo chown -R schoolmusic:schoolmusic /opt/school-break-music
sudo chmod +x /opt/school-break-music/start.sh
```

## 4. Проверить ручной запуск

```bash
cd /opt/school-break-music
sudo -u schoolmusic PORT=3000 ADMIN_LOGIN=zavuch ADMIN_PASSWORD='#407812!' node server.js
```

Откройте с другого компьютера в сети:

```text
http://VM_IP:3000
```

Логин:

```text
zavuch
```

Пароль:

```text
#407812!
```

Остановить ручной запуск можно `Ctrl+C`.

## 5. Включить автозапуск через systemd

```bash
sudo cp /opt/school-break-music/school-break-music.service /etc/systemd/system/school-break-music.service
sudo systemctl daemon-reload
sudo systemctl enable --now school-break-music
sudo systemctl status school-break-music
```

Проверка логов:

```bash
journalctl -u school-break-music -f
```

## 6. Открыть доступ из школьной сети

Сервер слушает порт `3000`. В браузере на любом компьютере той же сети:

```text
http://VM_IP:3000
```

Если на VM включен firewall `ufw`:

```bash
sudo ufw allow 3000/tcp
sudo ufw status
```

Если используется другой firewall, откройте входящий TCP-порт `3000`.

## 7. Где лежат данные

```text
/opt/school-break-music/index.html
/opt/school-break-music/server.js
/opt/school-break-music/data/config.json
/opt/school-break-music/data/uploads/
```

`config.json` хранит расписание и список треков.  
`data/uploads` хранит загруженные аудиофайлы.

## 8. Время и часовой пояс

Расписание считается по времени VM, а не по времени компьютера, где открыт браузер.

Backend отдает текущее время через `/api/time`, а браузер применяет часовой пояс из `data/config.json`:

```json
"timezone": "Europe/Riga"
```

Если школа работает в другом часовом поясе, измените это значение в JSON через админку или напрямую в файле `data/config.json`.

Важно, чтобы время на VM было правильным:

```bash
timedatectl
sudo timedatectl set-ntp true
```

## 9. Резервная копия

Перед обновлениями удобно сохранить данные:

```bash
sudo tar -czf /root/school-break-music-backup.tar.gz /opt/school-break-music/data
```

## 10. Обновление проекта

Скопируйте новые файлы проекта в `/opt/school-break-music`, но не удаляйте папку `data`, если хотите сохранить расписание и музыку.

```bash
sudo systemctl stop school-break-music
sudo cp -a /tmp/school-break-music/index.html /opt/school-break-music/
sudo cp -a /tmp/school-break-music/server.js /opt/school-break-music/
sudo cp -a /tmp/school-break-music/package.json /opt/school-break-music/
sudo chown -R schoolmusic:schoolmusic /opt/school-break-music
sudo systemctl start school-break-music
```
