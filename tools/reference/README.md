# Rebuilding script-reference.html

Run these from the `Veltrix.com` folder after the engine's C# API changes:

```
python tools/reference/extract_api.py "<path to Veltrix_Engine_New_UI>/Scripting/Veltrix.Core" tools/reference/api.json
python tools/reference/build_reference.py tools/reference/api.json script-reference.html tools/reference/reference_template.html
```
