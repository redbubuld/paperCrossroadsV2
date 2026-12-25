import base64
r=lambda f:open(f,encoding='utf8').read()
b=lambda f:base64.b64encode(open('../'+f,'rb').read()).decode()
fonts=f"@font-face{{font-family:'Plus Jakarta Sans';font-weight:400 800;font-display:swap;src:url(data:font/woff2;base64,{b('jk.woff2')}) format('woff2')}}\n@font-face{{font-family:'Material Symbols Rounded';font-weight:500;font-display:block;src:url(data:font/woff2;base64,{b('ms.woff2')}) format('woff2')}}\n"
open('../index.html','w',encoding='utf8').write(f'''<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PaperCrossRoads, mockup v2</title>
<meta name="claude:search" content="Clickable mockup of PaperCrossRoads, a web app that shows your GPS position on a photographed paper map. A demo bar switches screen, phone or computer view, language, theme and state. Covers the first page, map list, automatic photo correction, photo to GPX, route editor and settings.">
<style>
{fonts}{r('style.css')}</style>
</head>
<body>
{r('corps.html')}<script>
{r('app.js')}</script>
</body>
</html>
''')
