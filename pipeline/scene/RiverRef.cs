using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using TMPro;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Animations;
using UnityEngine;
using UnityEngine.UI;

// Scratch-copy only. Dumps Map1_River zone data and renders reference images for the Studio.
public static class RiverRef
{
    const string ScenePath = "Assets/Scenes/Map1_River.unity";
    const string Root = "C:/prj/LumberCity_Tool/Tools/LumberCityStudio";
    const int Res = 1024;
    const float Margin = 1.4f;
    const float GameplayMargin = 1.6f;

    static readonly string DataDir = Root + "/data";
    static readonly string RefDir = Root + "/data/_ref_unity_river";
    static readonly string SpriteDir = Root + "/data/_ref_unity_river/sprites";

    static readonly string[] Zones =
    {
        "Vùng nạp máy 1", "Vùng nạp máy 2", "Vùng nạp máy 3",
        "Vùng nhận thành phẩm 1", "Vùng nhận thành phẩm 2", "Vùng nhận thành phẩm 3",
        "Ô nâng cấp máy cưa 1", "Ô nâng cấp máy cưa 2", "Ô nâng cấp máy cưa 3",
        "Ô nâng cấp máy cưa 3 (1)", "Ô nhận tiền",
        "Máy cưa 1", "Máy cưa 2", "Máy cưa 3",
    };
    static readonly string[] Others = { "Main Camera", "Pos_1", "PosIntro", "Pos_2", "Directional Light" };
    static readonly string[] SearchWords = { "logger", "bot", "hire", "buy", "recruit", "worker", "thue", "mua", "tuyen", "cong nhan", "nhan vien", "staff", "lumberjack", "lumber" };
    static readonly string[] ProjectWords = { "logger", "bot", "hire", "buy", "recruit", "worker", "staff", "lumberjack" };

    static readonly HashSet<Sprite> usedSprites = new HashSet<Sprite>();
    static readonly HashSet<TMP_FontAsset> usedFonts = new HashSet<TMP_FontAsset>();
    static bool collect;

    public static void Run()
    {
        try { RunInner(); }
        catch (Exception e) { Debug.LogError("RiverRef FAILED: " + e); EditorApplication.Exit(3); }
    }

    static void RunInner()
    {
        Directory.CreateDirectory(RefDir);
        Directory.CreateDirectory(SpriteDir);
        var scene = EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        var roots = scene.GetRootGameObjects();
        Debug.Log("RiverRef: opened " + scene.path + " roots=" + roots.Length);

        // ---- targets ----
        var targets = new List<GameObject>();
        foreach (var r in roots) Collect(r.transform, targets);
        var map = FindFirst(roots, "Asset_Map001");
        var mainGo = targets.FirstOrDefault(g => Nfc(g.name) == "Main Camera");
        var mainCam = mainGo ? mainGo.GetComponent<Camera>() : null;
        var pos1 = targets.FirstOrDefault(g => Nfc(g.name) == "Pos_1");
        var renderTargets = targets.Where(g => !Others.Any(o => Nfc(o) == Nfc(g.name))).ToList();
        Debug.Log("RiverRef: targets=" + targets.Count + " render=" + renderTargets.Count + " mainCam=" + (mainCam != null));

        // ---- dump ----
        collect = true;
        var objList = new List<object>();
        int truckIdx = 0;
        var slugs = new Dictionary<GameObject, string>();
        foreach (var go in targets)
        {
            var nodes = new List<object>();
            Flatten(go.transform, nodes);
            string slug = SlugFor(go.name, ref truckIdx);
            slugs[go] = slug;
            Bounds fb; bool hasFrame = FrameBounds(go, out fb);
            objList.Add(D(
                "name", go.name, "slug", slug, "path", PathOf(go.transform),
                "activeSelf", go.activeSelf, "activeInHierarchy", go.activeInHierarchy,
                "rendered", renderTargets.Contains(go),
                "framingBounds", hasFrame ? (object)fb : null,
                "subtreeNodes", nodes.Count,
                "subtree", nodes));
        }
        collect = false;

        var mapNode = map ? Node(map) : null;
        var env = D(
            "ambientMode", RenderSettings.ambientMode.ToString(),
            "ambientSkyColor", RenderSettings.ambientSkyColor,
            "ambientEquatorColor", RenderSettings.ambientEquatorColor,
            "ambientGroundColor", RenderSettings.ambientGroundColor,
            "ambientIntensity", RenderSettings.ambientIntensity,
            "ambientLight", RenderSettings.ambientLight,
            "skybox", RenderSettings.skybox ? RenderSettings.skybox.name : null,
            "skyboxAsset", RenderSettings.skybox ? AssetDatabase.GetAssetPath(RenderSettings.skybox) : null,
            "skyboxShader", RenderSettings.skybox && RenderSettings.skybox.shader ? RenderSettings.skybox.shader.name : null,
            "fog", RenderSettings.fog,
            "fogColor", RenderSettings.fogColor,
            "fogMode", RenderSettings.fogMode.ToString(),
            "fogDensity", RenderSettings.fogDensity,
            "fogStartEnd", new float[] { RenderSettings.fogStartDistance, RenderSettings.fogEndDistance },
            "defaultReflectionMode", RenderSettings.defaultReflectionMode.ToString(),
            "customReflectionTexture", RenderSettings.customReflectionTexture ? RenderSettings.customReflectionTexture.name : null);

        var lightList = new List<object>();
        foreach (var r in roots)
            foreach (var li in r.GetComponentsInChildren<Light>(true))
                lightList.Add(LightD(li));

        // ---- sprites / fonts ----
        var spriteRecs = new List<object>();
        Directory.CreateDirectory(SpriteDir);
        var nameCount = new Dictionary<string, int>();
        foreach (var s in usedSprites.OrderBy(x => x.name, StringComparer.Ordinal))
        {
            try
            {
                string baseName = SafeName(s.name);
                int n; nameCount.TryGetValue(baseName, out n);
                nameCount[baseName] = n + 1;
                string file = n == 0 ? baseName : baseName + "_" + (n + 1);
                ExportSprite(s, SpriteDir + "/" + file + ".png");
                var rec = SpriteD(s);
                rec["file"] = "sprites/" + file + ".png";
                spriteRecs.Add(rec);
            }
            catch (Exception e) { Debug.LogError("RiverRef sprite " + s.name + ": " + e.Message); }
        }
        var fontRecs = new List<object>();
        foreach (var f in usedFonts)
        {
            fontRecs.Add(D(
                "name", f.name,
                "asset", AssetDatabase.GetAssetPath(f),
                "sourceFontFile", f.sourceFontFile ? AssetDatabase.GetAssetPath(f.sourceFontFile) : null,
                "sourceFontFileName", f.sourceFontFile ? f.sourceFontFile.name : null,
                "pointSize", f.faceInfo.pointSize,
                "atlasSize", new int[] { f.atlasWidth, f.atlasHeight }));
        }

        // ---- search (whole scene + project) ----
        var search = SearchScene(roots);
        var projHits = new List<object>();
        foreach (var w in ProjectWords)
        {
            var guids = AssetDatabase.FindAssets(w);
            projHits.Add(D("word", w, "count", guids.Length,
                "paths", guids.Select(g => AssetDatabase.GUIDToAssetPath(g)).Take(80).ToList()));
        }
        search["projectHits"] = projHits;

        var dump = D(
            "scene", ScenePath,
            "unity", Application.unityVersion,
            "units", "Unity world space, metres, left-handed. Quaternions [x,y,z,w]. localToWorldMatrix = Matrix4x4 m[0..15] (column-major, Unity order).",
            "Asset_Map001", mapNode,
            "renderSettings", env,
            "lights", lightList,
            "objects", objList,
            "sprites", spriteRecs,
            "fonts", fontRecs,
            "search", search);
        var sb = new StringBuilder();
        J(sb, dump);
        File.WriteAllText(DataDir + "/river_zones_unity.json", sb.ToString(), new UTF8Encoding(false));
        Debug.Log("RiverRef: wrote river_zones_unity.json (" + sb.Length + " chars), sprites=" + spriteRecs.Count + " fonts=" + fontRecs.Count);

        // ---- every GameObject (SCENE-R7) ----
        var allObjs = new List<object>();
        foreach (var r in roots)
            foreach (var t in r.GetComponentsInChildren<Transform>(true)) allObjs.Add(Brief(t));
        var allDump = D("scene", ScenePath, "unity", Application.unityVersion, "count", allObjs.Count,
            "units", "world = Unity world; local = relative to parent; euler = degrees; lossyScale = world scale",
            "worker", WorkerInfo(), "objects", allObjs);
        var asb = new StringBuilder();
        J(asb, allDump);
        File.WriteAllText(DataDir + "/scene_river_unity_all.json", asb.ToString(), new UTF8Encoding(false));
        Debug.Log("RiverRef: wrote scene_river_unity_all.json objects=" + allObjs.Count);

        // ---- renders ----
        var camLog = new List<object>();
        try { RenderAll(roots, renderTargets, slugs, mainCam, pos1, map, camLog); }
        catch (Exception e) { Debug.LogError("RiverRef render failed: " + e); }
        var camSb = new StringBuilder();
        J(camSb, D("resolution", Res, "antiAliasing", 4, "format", "PNG, 1024x1024, Unity ReadPixels (upright)",
            "topDownConvention", "orthographic, rotation Euler(90,0,0): image right = world +X, image up = world +Z",
            "margins", D("topDown", Margin, "gameplay", GameplayMargin),
            "cullingMask", -1,
            "cameras", camLog));
        File.WriteAllText(RefDir + "/cameras.json", camSb.ToString(), new UTF8Encoding(false));
        Debug.Log("RiverRef: done. renders=" + camLog.Count);
    }

    // ================= target selection =================

    static void Collect(Transform t, List<GameObject> list)
    {
        if (IsTarget(t.name)) { list.Add(t.gameObject); return; }
        for (int i = 0; i < t.childCount; i++) Collect(t.GetChild(i), list);
    }

    static bool IsTarget(string name)
    {
        string n = Nfc(name);
        foreach (var z in Zones) if (Nfc(z) == n) return true;
        foreach (var o in Others) if (Nfc(o) == n) return true;
        return Regex.IsMatch(n, @"^Truck( \(\d+\))?$");
    }

    static string SlugFor(string name, ref int truckIdx)
    {
        string n = Nfc(name);
        if (n == "Ô nâng cấp máy cưa 3 (1)") return "level2_pad";
        if (Regex.IsMatch(n, @"^Truck( \(\d+\))?$")) { truckIdx++; return "truck_" + truckIdx; }
        return Slug(n);
    }

    static GameObject FindFirst(GameObject[] roots, string name)
    {
        foreach (var r in roots)
            foreach (var t in r.GetComponentsInChildren<Transform>(true))
                if (Nfc(t.name) == Nfc(name)) return t.gameObject;
        return null;
    }

    static string Nfc(string s) { return s.Normalize(NormalizationForm.FormC); }

    static string Slug(string s)
    {
        var sb = new StringBuilder();
        foreach (char ch in s.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark) continue;
            char c = ch == 'đ' ? 'd' : ch == 'Đ' ? 'D' : ch;
            if (c < 128 && char.IsLetterOrDigit(c)) sb.Append(char.ToLowerInvariant(c));
            else if (sb.Length > 0 && sb[sb.Length - 1] != '_') sb.Append('_');
        }
        return sb.ToString().TrimEnd('_');
    }

    static string Fold(string s)
    {
        return Slug(s).Replace('_', ' ');
    }

    static string SafeName(string s)
    {
        return new string(s.Select(c => Array.IndexOf(Path.GetInvalidFileNameChars(), c) >= 0 ? '_' : c).ToArray());
    }

    static string PathOf(Transform t)
    {
        string s = t.name;
        while (t.parent != null) { t = t.parent; s = t.name + "/" + s; }
        return s;
    }

    static void Flatten(Transform t, List<object> outList)
    {
        outList.Add(Node(t.gameObject));
        for (int i = 0; i < t.childCount; i++) Flatten(t.GetChild(i), outList);
    }

    static bool UnderNamed(Transform t, string name)
    {
        for (var p = t; p != null; p = p.parent) if (Nfc(p.name) == Nfc(name)) return true;
        return false;
    }

    // ================= node dump =================

    static Dictionary<string, object> Node(GameObject go)
    {
        var t = go.transform;
        var d = D(
            "name", go.name,
            "path", PathOf(t),
            "activeSelf", go.activeSelf,
            "activeInHierarchy", go.activeInHierarchy,
            "prefabAsset", PrefabAsset(go),
            "localPosition", t.localPosition,
            "localRotation", t.localRotation,
            "localEulerAngles", t.localEulerAngles,
            "localScale", t.localScale,
            "worldPosition", t.position,
            "worldRotation", t.rotation,
            "worldEulerAngles", t.eulerAngles,
            "lossyScale", t.lossyScale,
            "localToWorldMatrix", t.localToWorldMatrix);
        var comps = new List<object>();
        var renderers = new List<object>();
        var colliders = new List<object>();
        var images = new List<object>();
        var texts = new List<object>();
        var canvases = new List<object>();
        var scalers = new List<object>();
        var cams = new List<object>();
        var lights = new List<object>();
        var scripts = new List<object>();
        foreach (var c in go.GetComponents<Component>())
        {
            if (c == null) { comps.Add("MISSING"); continue; }
            comps.Add(c.GetType().Name);
            switch (c)
            {
                case MeshFilter mf: d["meshFilter"] = MeshF(mf); break;
                case Renderer r: renderers.Add(Rend(r)); break;
                case Collider col: colliders.Add(ColD(col)); break;
                case RectTransform rt: d["rectTransform"] = D(
                    "sizeDelta", rt.sizeDelta, "rect", rt.rect, "pivot", rt.pivot,
                    "anchorMin", rt.anchorMin, "anchorMax", rt.anchorMax,
                    "anchoredPosition3D", rt.anchoredPosition3D,
                    "offsetMin", rt.offsetMin, "offsetMax", rt.offsetMax); break;
                case Canvas cv: canvases.Add(D(
                    "renderMode", cv.renderMode.ToString(), "sortingOrder", cv.sortingOrder,
                    "sortingLayer", cv.sortingLayerName, "overrideSorting", cv.overrideSorting,
                    "worldCamera", cv.worldCamera ? cv.worldCamera.name : null,
                    "planeDistance", cv.planeDistance, "scaleFactor", cv.scaleFactor,
                    "referencePixelsPerUnit", cv.referencePixelsPerUnit, "pixelPerfect", cv.pixelPerfect,
                    "enabled", cv.enabled)); break;
                case CanvasScaler cs: scalers.Add(D(
                    "uiScaleMode", cs.uiScaleMode.ToString(), "referenceResolution", cs.referenceResolution,
                    "screenMatchMode", cs.screenMatchMode.ToString(), "matchWidthOrHeight", cs.matchWidthOrHeight,
                    "referencePixelsPerUnit", cs.referencePixelsPerUnit, "dynamicPixelsPerUnit", cs.dynamicPixelsPerUnit)); break;
                case Image img: images.Add(ImageD(img)); break;
                case TMP_Text tmp: texts.Add(TmpD(tmp)); break;
                case Text legacy: texts.Add(D("type", "UnityEngine.UI.Text", "enabled", legacy.enabled,
                    "text", legacy.text, "font", legacy.font ? legacy.font.name : null, "fontSize", legacy.fontSize,
                    "color", legacy.color, "fontStyle", legacy.fontStyle.ToString(), "alignment", legacy.alignment.ToString())); break;
                case Camera cam: cams.Add(D(
                    "orthographic", cam.orthographic, "orthographicSize", cam.orthographicSize,
                    "fieldOfView", cam.fieldOfView, "nearClip", cam.nearClipPlane, "farClip", cam.farClipPlane,
                    "clearFlags", cam.clearFlags.ToString(), "backgroundColor", cam.backgroundColor,
                    "cullingMask", cam.cullingMask, "depth", cam.depth, "rect", cam.rect)); break;
                case Light li: lights.Add(LightD(li)); break;
                case MonoBehaviour mb:
                    {
                        var ms = MonoScript.FromMonoBehaviour(mb);
                        scripts.Add(D(
                            "class", mb.GetType().Name,
                            "enabled", mb.enabled,
                            "scriptAsset", ms ? AssetDatabase.GetAssetPath(ms) : null,
                            "fields", SerFields(mb)));
                        break;
                    }
            }
        }
        d["components"] = comps;
        if (renderers.Count > 0) d["renderers"] = renderers;
        if (colliders.Count > 0) d["colliders"] = colliders;
        if (canvases.Count > 0) d["canvases"] = canvases;
        if (scalers.Count > 0) d["canvasScalers"] = scalers;
        if (images.Count > 0) d["images"] = images;
        if (texts.Count > 0) d["texts"] = texts;
        if (cams.Count > 0) d["cameras"] = cams;
        if (lights.Count > 0) d["lights"] = lights;
        if (scripts.Count > 0) d["scripts"] = scripts;
        return d;
    }

    static string PrefabAsset(GameObject go)
    {
        if (!PrefabUtility.IsPartOfAnyPrefab(go)) return null;
        var src = PrefabUtility.GetCorrespondingObjectFromSource(go);
        return src ? AssetDatabase.GetAssetPath(src) : null;
    }

    static Dictionary<string, object> MeshF(MeshFilter mf)
    {
        var m = mf.sharedMesh;
        var d = D("mesh", m ? m.name : null, "meshAsset", m ? AssetDatabase.GetAssetPath(m) : null);
        if (m) { d["vertexCount"] = m.vertexCount; d["subMeshCount"] = m.subMeshCount; d["meshBoundsLocal"] = m.bounds; }
        return d;
    }

    static Dictionary<string, object> Rend(Renderer r)
    {
        var mats = new List<object>();
        foreach (var m in r.sharedMaterials) mats.Add(MatD(m));
        return D(
            "type", r.GetType().Name,
            "enabled", r.enabled,
            "activeInHierarchy", r.gameObject.activeInHierarchy,
            "shadowCastingMode", r.shadowCastingMode.ToString(),
            "receiveShadows", r.receiveShadows,
            "boundsCenter", r.bounds.center,
            "boundsSize", r.bounds.size,
            "materials", mats);
    }

    static Dictionary<string, object> MatD(Material m)
    {
        if (m == null) return D("material", null);
        var d = D("name", m.name, "assetPath", AssetDatabase.GetAssetPath(m),
            "shader", m.shader ? m.shader.name : null,
            "shaderAsset", m.shader ? AssetDatabase.GetAssetPath(m.shader) : null);
        if (m.HasProperty("_Color")) d["_Color"] = m.GetColor("_Color");
        if (m.HasProperty("_BaseColor")) d["_BaseColor"] = m.GetColor("_BaseColor");
        if (m.HasProperty("_MainTex"))
        {
            var t = m.GetTexture("_MainTex");
            d["_MainTex"] = t ? D("name", t.name, "assetPath", AssetDatabase.GetAssetPath(t), "size", new int[] { t.width, t.height }) : null;
            d["mainTextureScale"] = m.GetTextureScale("_MainTex");
            d["mainTextureOffset"] = m.GetTextureOffset("_MainTex");
        }
        return d;
    }

    static Dictionary<string, object> ColD(Collider c)
    {
        var d = D("type", c.GetType().Name, "enabled", c.enabled, "isTrigger", c.isTrigger,
            "boundsCenter", c.bounds.center, "boundsSize", c.bounds.size);
        switch (c)
        {
            case BoxCollider b: d["center"] = b.center; d["size"] = b.size; break;
            case SphereCollider s: d["center"] = s.center; d["radius"] = s.radius; break;
            case CapsuleCollider cap: d["center"] = cap.center; d["radius"] = cap.radius; d["height"] = cap.height; d["direction"] = cap.direction; break;
            case MeshCollider mc: d["sharedMesh"] = mc.sharedMesh ? mc.sharedMesh.name : null; d["convex"] = mc.convex; break;
        }
        return d;
    }

    static Dictionary<string, object> ImageD(Image img)
    {
        var d = D("enabled", img.enabled, "color", img.color, "type", img.type.ToString(),
            "preserveAspect", img.preserveAspect, "raycastTarget", img.raycastTarget,
            "pixelsPerUnit", img.pixelsPerUnit, "fillMethod", img.fillMethod.ToString(),
            "fillAmount", img.fillAmount, "material", img.material ? img.material.name : null);
        var s = img.sprite;
        if (s)
        {
            if (collect) usedSprites.Add(s);
            d["sprite"] = SpriteD(s);
        }
        else d["sprite"] = null;
        return d;
    }

    static Dictionary<string, object> SpriteD(Sprite s)
    {
        var tex = s.texture;
        return D("name", s.name,
            "assetPath", AssetDatabase.GetAssetPath(s),
            "texture", tex ? tex.name : null,
            "textureAssetPath", tex ? AssetDatabase.GetAssetPath(tex) : null,
            "textureSize", tex ? new int[] { tex.width, tex.height } : null,
            "rect", s.rect,
            "textureRect", s.textureRect,
            "pivot", s.pivot,
            "border", s.border,
            "pixelsPerUnit", s.pixelsPerUnit,
            "packed", s.packed,
            "packingRotation", s.packingRotation.ToString());
    }

    static Dictionary<string, object> TmpD(TMP_Text t)
    {
        var f = t.font;
        if (f && collect) usedFonts.Add(f);
        return D("type", t.GetType().Name, "enabled", t.enabled, "text", t.text,
            "font", f ? f.name : null,
            "fontAsset", f ? AssetDatabase.GetAssetPath(f) : null,
            "fontSourceFile", (f && f.sourceFontFile) ? AssetDatabase.GetAssetPath(f.sourceFontFile) : null,
            "fontSharedMaterial", t.fontSharedMaterial ? t.fontSharedMaterial.name : null,
            "fontSize", t.fontSize,
            "enableAutoSizing", t.enableAutoSizing,
            "fontSizeMin", t.fontSizeMin,
            "fontSizeMax", t.fontSizeMax,
            "color", t.color,
            "faceColor", t.faceColor,
            "fontStyle", t.fontStyle.ToString(),
            "alignment", t.alignment.ToString(),
            "outlineWidth", t.outlineWidth,
            "outlineColor", t.outlineColor,
            "characterSpacing", t.characterSpacing,
            "wordSpacing", t.wordSpacing,
            "lineSpacing", t.lineSpacing,
            "paragraphSpacing", t.paragraphSpacing,
            "margin", t.margin,
            "enableWordWrapping", t.enableWordWrapping,
            "overflowMode", t.overflowMode.ToString(),
            "richText", t.richText);
    }

    static Dictionary<string, object> LightD(Light li)
    {
        return D("name", li.name, "path", PathOf(li.transform), "activeInHierarchy", li.gameObject.activeInHierarchy,
            "type", li.type.ToString(), "enabled", li.enabled,
            "color", li.color, "intensity", li.intensity, "bounceIntensity", li.bounceIntensity,
            "rotation", li.transform.rotation, "eulerAngles", li.transform.eulerAngles,
            "position", li.transform.position,
            "range", li.range, "spotAngle", li.spotAngle,
            "shadows", li.shadows.ToString(), "shadowStrength", li.shadowStrength,
            "shadowResolution", li.shadowResolution.ToString(), "shadowBias", li.shadowBias,
            "shadowNormalBias", li.shadowNormalBias, "shadowNearPlane", li.shadowNearPlane,
            "lightmapBakeType", li.lightmapBakeType.ToString(), "cullingMask", li.cullingMask,
            "cookie", li.cookie ? li.cookie.name : null);
    }

    // Serialized field values of a MonoBehaviour (top level; arrays up to 64 elements).
    static Dictionary<string, object> SerFields(MonoBehaviour mb)
    {
        var res = D();
        try
        {
            var so = new SerializedObject(mb);
            var it = so.GetIterator();
            bool enter = true;
            while (it.NextVisible(enter))
            {
                enter = false;
                if (it.propertyPath == "m_Script") continue;
                res[it.propertyPath] = PropV(it);
            }
        }
        catch (Exception e) { res["_error"] = e.Message; }
        return res;
    }

    static object PropV(SerializedProperty p)
    {
        if (p.isArray)
        {
            var l = new List<object>();
            int n = Mathf.Min(p.arraySize, 64);
            for (int i = 0; i < n; i++) l.Add(Scalar(p.GetArrayElementAtIndex(i)));
            if (p.arraySize > 64) l.Add("...(" + p.arraySize + ")");
            return l;
        }
        return Scalar(p);
    }

    static object Scalar(SerializedProperty p)
    {
        switch (p.propertyType)
        {
            case SerializedPropertyType.Integer: return p.intValue;
            case SerializedPropertyType.Boolean: return p.boolValue;
            case SerializedPropertyType.Float: return p.floatValue;
            case SerializedPropertyType.String: return p.stringValue;
            case SerializedPropertyType.Enum:
                if (p.enumValueIndex >= 0 && p.enumValueIndex < p.enumDisplayNames.Length) return p.enumDisplayNames[p.enumValueIndex];
                return p.enumValueIndex;
            case SerializedPropertyType.Color: return p.colorValue;
            case SerializedPropertyType.Vector2: return p.vector2Value;
            case SerializedPropertyType.Vector3: return p.vector3Value;
            case SerializedPropertyType.Vector4: return p.vector4Value;
            case SerializedPropertyType.Quaternion: return p.quaternionValue;
            case SerializedPropertyType.Rect: return p.rectValue;
            case SerializedPropertyType.Bounds: return p.boundsValue;
            case SerializedPropertyType.LayerMask: return p.intValue;
            case SerializedPropertyType.ObjectReference:
                {
                    var o = p.objectReferenceValue;
                    if (!o) return null;
                    string ap = AssetDatabase.GetAssetPath(o);
                    return o.name + " (" + o.GetType().Name + ")" + (ap.Length > 0 ? " @" + ap : "");
                }
        }
        return null;
    }

    // ================= scene search =================

    static Dictionary<string, object> SearchScene(GameObject[] roots)
    {
        var hits = new List<object>();
        var tmpAll = new List<object>();
        var spriteNames = new SortedSet<string>(StringComparer.Ordinal);
        var classNames = new SortedSet<string>(StringComparer.Ordinal);
        var nameHits = new List<object>();
        foreach (var r in roots)
        {
            foreach (var t in r.GetComponentsInChildren<Transform>(true))
            {
                var go = t.gameObject;
                string path = PathOf(t);
                string fname = Fold(go.name);
                foreach (var w in SearchWords)
                    if (fname.Contains(w)) nameHits.Add(D("kind", "gameObject", "word", w, "path", path, "active", go.activeInHierarchy));
            }
            foreach (var tmp in r.GetComponentsInChildren<TMP_Text>(true))
            {
                string path = PathOf(tmp.transform);
                tmpAll.Add(D("path", path, "active", tmp.gameObject.activeInHierarchy, "text", tmp.text));
                string ft = Fold(tmp.text ?? "");
                foreach (var w in SearchWords)
                    if (ft.Contains(w)) hits.Add(D("kind", "TMP text", "word", w, "path", path, "text", tmp.text));
            }
            foreach (var img in r.GetComponentsInChildren<Image>(true))
            {
                if (img.sprite == null) continue;
                spriteNames.Add(img.sprite.name);
                string fs = Fold(img.sprite.name);
                foreach (var w in SearchWords)
                    if (fs.Contains(w)) hits.Add(D("kind", "sprite", "word", w, "path", PathOf(img.transform), "sprite", img.sprite.name));
            }
            foreach (var mb in r.GetComponentsInChildren<MonoBehaviour>(true))
            {
                if (mb == null) continue;
                classNames.Add(mb.GetType().Name);
                string fc = Fold(mb.GetType().Name);
                foreach (var w in SearchWords)
                    if (fc.Contains(w)) hits.Add(D("kind", "script class", "word", w, "path", PathOf(mb.transform), "class", mb.GetType().Name));
            }
        }
        return D(
            "keywords", SearchWords,
            "gameObjectNameHits", nameHits,
            "sceneHits", hits,
            "tmpTextsAll", tmpAll,
            "imageSpriteNamesAll", spriteNames.ToList(),
            "scriptClassesAll", classNames.ToList());
    }

    // ================= rendering =================

    static bool FrameBounds(GameObject go, out Bounds b)
    {
        b = default(Bounds);
        bool any = false;
        foreach (var r in go.GetComponentsInChildren<Renderer>(true))
        {
            if (!r.enabled || !r.gameObject.activeInHierarchy) continue;
            if (!any) { b = r.bounds; any = true; } else b.Encapsulate(r.bounds);
        }
        var corners = new Vector3[4];
        foreach (var g in go.GetComponentsInChildren<Graphic>(true))
        {
            if (!g.enabled || !g.gameObject.activeInHierarchy) continue;
            ((RectTransform)g.transform).GetWorldCorners(corners);
            foreach (var p in corners)
            {
                if (!any) { b = new Bounds(p, Vector3.zero); any = true; } else b.Encapsulate(p);
            }
        }
        return any;
    }

    static bool FrameScene(GameObject[] roots, out Bounds b)
    {
        b = default(Bounds);
        bool any = false;
        var corners = new Vector3[4];
        foreach (var root in roots)
        {
            foreach (var r in root.GetComponentsInChildren<Renderer>(true))
            {
                if (!r.enabled || !r.gameObject.activeInHierarchy || UnderNamed(r.transform, "Sông")) continue;
                if (!any) { b = r.bounds; any = true; } else b.Encapsulate(r.bounds);
            }
            foreach (var g in root.GetComponentsInChildren<Graphic>(true))
            {
                if (!g.enabled || !g.gameObject.activeInHierarchy || UnderNamed(g.transform, "Sông")) continue;
                ((RectTransform)g.transform).GetWorldCorners(corners);
                foreach (var p in corners)
                {
                    if (!any) { b = new Bounds(p, Vector3.zero); any = true; } else b.Encapsulate(p);
                }
            }
        }
        return any;
    }

    static void TopDown(Camera cam, Bounds b, float margin)
    {
        float dist = b.extents.y + 50f;
        cam.orthographic = true;
        cam.orthographicSize = Mathf.Max(b.extents.x, b.extents.z) * margin;
        cam.nearClipPlane = 0.1f;
        cam.farClipPlane = 2f * dist + 20f;
        cam.transform.SetPositionAndRotation(b.center + Vector3.up * dist, Quaternion.Euler(90f, 0f, 0f));
    }

    static void GameplayAngle(Camera cam, Quaternion rot, Bounds b, float margin)
    {
        Quaternion inv = Quaternion.Inverse(rot);
        float mx = 0f, my = 0f;
        for (int i = 0; i < 8; i++)
        {
            Vector3 c = b.center + new Vector3((i & 1) == 0 ? -b.extents.x : b.extents.x,
                                               (i & 2) == 0 ? -b.extents.y : b.extents.y,
                                               (i & 4) == 0 ? -b.extents.z : b.extents.z);
            Vector3 l = inv * (c - b.center);
            mx = Mathf.Max(mx, Mathf.Abs(l.x));
            my = Mathf.Max(my, Mathf.Abs(l.y));
        }
        float R = b.extents.magnitude;
        float dist = R + 50f;
        cam.orthographic = true;
        cam.orthographicSize = Mathf.Max(mx, my) * margin;
        cam.nearClipPlane = 0.1f;
        cam.farClipPlane = 2f * dist + 20f;
        cam.transform.SetPositionAndRotation(b.center - (rot * Vector3.forward) * dist, rot);
    }

    static void RenderAll(GameObject[] roots, List<GameObject> targets, Dictionary<GameObject, string> slugs,
        Camera mainCam, GameObject pos1, GameObject map, List<object> camLog)
    {
        var phone = new[] { new[] { 390, 844 }, new[] { 844, 390 } };
        var camGo = new GameObject("RiverRefCam") { hideFlags = HideFlags.HideAndDontSave };
        var cam = camGo.AddComponent<Camera>();
        cam.enabled = false;
        cam.clearFlags = mainCam.clearFlags;
        cam.backgroundColor = mainCam.backgroundColor;
        cam.cullingMask = -1;
        try
        {
            foreach (var go in targets)
            {
                Bounds b;
                if (!FrameBounds(go, out b)) { Debug.LogWarning("RiverRef: no renderers for " + go.name); continue; }
                string slug = slugs[go];
                try
                {
                    TopDown(cam, b, Margin);
                    Shoot(cam, RefDir + "/" + slug + ".png", D("kind", "top-down", "target", go.name, "slug", slug, "margin", Margin,
                        "framingBounds", b, "framingSource", "union of active Renderer.bounds + active Graphic RectTransform world corners"), camLog);
                    GameplayAngle(cam, mainCam.transform.rotation, b, GameplayMargin);
                    Shoot(cam, RefDir + "/" + slug + "_cam.png", D("kind", "gameplay-angle", "target", go.name, "slug", slug, "margin", GameplayMargin,
                        "rotationFrom", "Main Camera", "framingBounds", b), camLog);
                }
                catch (Exception e) { Debug.LogError("RiverRef render " + go.name + ": " + e.Message); }
            }

            // whole map
            Bounds mb;
            if (FrameScene(roots, out mb))
            {
                TopDown(cam, mb, Margin);
                Shoot(cam, RefDir + "/map_top.png", D("kind", "map top-down", "target", "scene (all active renderers + graphics, except Sông)",
                    "margin", Margin, "framingBounds", mb), camLog);
            }

            // real Main Camera pose and projection
            cam.transform.SetPositionAndRotation(mainCam.transform.position, mainCam.transform.rotation);
            cam.orthographic = mainCam.orthographic;
            cam.orthographicSize = mainCam.orthographicSize;
            cam.fieldOfView = mainCam.fieldOfView;
            cam.nearClipPlane = mainCam.nearClipPlane;
            cam.farClipPlane = mainCam.farClipPlane;
            Shoot(cam, RefDir + "/map_main.png", D("kind", "map from Main Camera", "target", "Main Camera",
                "note", "square 1024 target; Main Camera projection (orthographic size as in scene)"), camLog);
            foreach (var sz in phone)
                ShootSize(cam, RefDir + "/map_main_" + sz[0] + "x" + sz[1] + ".png", sz[0], sz[1],
                    D("kind", "map from Main Camera", "target", "Main Camera", "note", "phone aspect; RT size = aspect"), camLog);

            // per-group top-downs: direct children of Asset_Map001 (Sông excluded)
            if (map != null)
                foreach (Transform ch in map.transform)
                {
                    if (Nfc(ch.name) == "Sông") continue;
                    Bounds gb;
                    if (!FrameBounds(ch.gameObject, out gb)) continue;
                    string gs = "group_" + Slug(ch.name);
                    try
                    {
                        TopDown(cam, gb, Margin);
                        Shoot(cam, RefDir + "/" + gs + ".png", D("kind", "top-down group", "target", ch.name,
                            "framingBounds", gb), camLog);
                    }
                    catch (Exception e) { Debug.LogError("RiverRef group " + ch.name + ": " + e.Message); }
                }

            // Pos_1 pose, projection of PAIntroCamera.introCamera (scene value)
            if (pos1 != null)
            {
                var ic = roots.SelectMany(r => r.GetComponentsInChildren<PAIntroCamera>(true)).FirstOrDefault();
                Camera introCam = null;
                if (ic != null)
                {
                    var f = typeof(PAIntroCamera).GetField("introCamera", BindingFlags.NonPublic | BindingFlags.Instance);
                    if (f != null) introCam = f.GetValue(ic) as Camera;
                }
                if (introCam == null) introCam = mainCam;
                cam.transform.SetPositionAndRotation(pos1.transform.position, pos1.transform.rotation);
                cam.orthographic = introCam.orthographic;
                cam.orthographicSize = introCam.orthographicSize;
                cam.fieldOfView = introCam.fieldOfView;
                cam.nearClipPlane = introCam.nearClipPlane;
                cam.farClipPlane = introCam.farClipPlane;
                Shoot(cam, RefDir + "/map_pos1.png", D("kind", "map from Pos_1", "target", "Pos_1",
                    "projectionFrom", introCam == mainCam ? "Main Camera" : "PAIntroCamera.introCamera (" + introCam.name + ")"), camLog);
                foreach (var sz in phone)
                    ShootSize(cam, RefDir + "/map_pos1_" + sz[0] + "x" + sz[1] + ".png", sz[0], sz[1],
                        D("kind", "map from Pos_1", "target", "Pos_1",
                          "projectionFrom", introCam == mainCam ? "Main Camera" : "PAIntroCamera.introCamera (" + introCam.name + ")"), camLog);
            }
        }
        finally
        {
            UnityEngine.Object.DestroyImmediate(camGo);
        }
    }

    static void Shoot(Camera cam, string file, Dictionary<string, object> info, List<object> camLog)
    {
        ShootSize(cam, file, Res, Res, info, camLog);
    }

    static void ShootSize(Camera cam, string file, int w, int h, Dictionary<string, object> info, List<object> camLog)
    {
        var rt = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32);
        rt.antiAliasing = 4;
        rt.Create();
        cam.targetTexture = rt;
        cam.aspect = (float)w / h;
        cam.Render();
        var prev = RenderTexture.active;
        RenderTexture.active = rt;
        var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
        tex.Apply(false);
        RenderTexture.active = prev;
        File.WriteAllBytes(file, tex.EncodeToPNG());
        cam.targetTexture = null;
        UnityEngine.Object.DestroyImmediate(tex);
        rt.Release();
        UnityEngine.Object.DestroyImmediate(rt);

        var t = cam.transform;
        info["file"] = Path.GetFileName(file);
        info["position"] = t.position;
        info["rotation"] = t.rotation;
        info["eulerAngles"] = t.eulerAngles;
        info["orthographic"] = cam.orthographic;
        info["orthographicSize"] = cam.orthographicSize;
        info["fieldOfView"] = cam.fieldOfView;
        info["aspect"] = (float)w / h;
        info["near"] = cam.nearClipPlane;
        info["far"] = cam.farClipPlane;
        info["clearFlags"] = cam.clearFlags.ToString();
        info["backgroundColor"] = cam.backgroundColor;
        info["cullingMask"] = cam.cullingMask;
        info["resolution"] = new int[] { w, h };
        info["antiAliasing"] = 4;
        camLog.Add(info);
        Debug.Log("RiverRef: wrote " + file);
    }

    static void ExportSprite(Sprite s, string file)
    {
        var tex = s.texture;
        var r = s.textureRect;
        var rt = RenderTexture.GetTemporary(tex.width, tex.height, 0, RenderTextureFormat.ARGB32);
        Graphics.Blit(tex, rt);
        var prev = RenderTexture.active;
        RenderTexture.active = rt;
        int w = Mathf.RoundToInt(r.width), h = Mathf.RoundToInt(r.height);
        int x = Mathf.RoundToInt(r.x), y = Mathf.RoundToInt(r.y);
        var outTex = new Texture2D(w, h, TextureFormat.RGBA32, false);
        outTex.ReadPixels(new Rect(x, y, w, h), 0, 0);
        outTex.Apply(false);
        RenderTexture.active = prev;
        File.WriteAllBytes(file, outTex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(outTex);
        RenderTexture.ReleaseTemporary(rt);
    }

    // ================= every GameObject (SCENE-R7) =================

    static Dictionary<string, object> Brief(Transform t)
    {
        var go = t.gameObject;
        var d = D(
            "name", go.name, "path", PathOf(t),
            "parentPath", t.parent ? PathOf(t.parent) : null,
            "siblingIndex", t.GetSiblingIndex(),
            "childCount", t.childCount,
            "activeSelf", go.activeSelf, "activeInHierarchy", go.activeInHierarchy,
            "prefabSource", PrefabAsset(go),
            "isPrefabInstanceRoot", PrefabUtility.IsAnyPrefabInstanceRoot(go),
            "localPosition", t.localPosition, "localEulerAngles", t.localEulerAngles,
            "localRotation", t.localRotation, "localScale", t.localScale,
            "worldPosition", t.position, "worldEulerAngles", t.eulerAngles,
            "worldRotation", t.rotation, "lossyScale", t.lossyScale);
        var comps = new List<object>();
        foreach (var c in go.GetComponents<Component>()) comps.Add(c == null ? "MISSING" : c.GetType().Name);
        d["components"] = comps;
        var mf = go.GetComponent<MeshFilter>();
        if (mf != null) d["meshFilter"] = MeshF(mf);
        var rl = new List<object>();
        foreach (var r in go.GetComponents<Renderer>())
        {
            var sm = r as SkinnedMeshRenderer;
            Mesh mesh = sm ? sm.sharedMesh : (mf ? mf.sharedMesh : null);
            var subs = new List<object>();
            var mats = r.sharedMaterials;
            for (int i = 0; i < mats.Length; i++)
            {
                var md = MatD(mats[i]);
                md["submeshIndex"] = i;
                subs.Add(md);
            }
            rl.Add(D("type", r.GetType().Name, "enabled", r.enabled,
                "mesh", mesh ? mesh.name : null,
                "meshAsset", mesh ? AssetDatabase.GetAssetPath(mesh) : null,
                "subMeshCount", mesh ? mesh.subMeshCount : 0,
                "materials", subs,
                "shadowCastingMode", r.shadowCastingMode.ToString(), "receiveShadows", r.receiveShadows,
                "boundsCenter", r.bounds.center, "boundsSize", r.bounds.size));
        }
        if (rl.Count > 0) d["renderers"] = rl;
        var cl = new List<object>();
        foreach (var c in go.GetComponents<Collider>()) cl.Add(ColD(c));
        if (cl.Count > 0) d["colliders"] = cl;
        var an = go.GetComponent<Animator>();
        if (an != null)
        {
            var rac = an.runtimeAnimatorController;
            var clips = new List<object>();
            if (rac != null)
                foreach (var c in rac.animationClips)
                    clips.Add(D("name", c.name, "length", c.length, "asset", AssetDatabase.GetAssetPath(c),
                        "isLooping", c.isLooping, "frameRate", c.frameRate));
            var states = new List<object>();
            var ac = rac as AnimatorController;
            if (ac != null)
                foreach (var layer in ac.layers)
                    foreach (var st in layer.stateMachine.states)
                        states.Add(D("layer", layer.name, "state", st.state.name,
                            "motion", st.state.motion ? st.state.motion.name : null,
                            "speed", st.state.speed, "speedParameter", st.state.speedParameterActive ? st.state.speedParameter : null,
                            "isDefault", layer.stateMachine.defaultState == st.state));
            d["animator"] = D("enabled", an.enabled, "controller", rac ? rac.name : null,
                "controllerAsset", rac ? AssetDatabase.GetAssetPath(rac) : null,
                "avatar", an.avatar ? an.avatar.name : null, "applyRootMotion", an.applyRootMotion,
                "cullingMode", an.cullingMode.ToString(), "clips", clips, "states", states);
        }
        var anim = go.GetComponent<Animation>();
        if (anim != null)
        {
            var acl = new List<object>();
            foreach (AnimationState s in anim)
                acl.Add(D("name", s.name, "clip", s.clip ? s.clip.name : null, "length", s.length, "speed", s.speed));
            d["animation"] = D("enabled", anim.enabled, "playAutomatically", anim.playAutomatically,
                "defaultClip", anim.clip ? anim.clip.name : null, "clips", acl);
        }
        var cam = go.GetComponent<Camera>();
        if (cam != null) d["camera"] = D("orthographic", cam.orthographic, "orthographicSize", cam.orthographicSize,
            "fieldOfView", cam.fieldOfView, "near", cam.nearClipPlane, "far", cam.farClipPlane);
        var lt = go.GetComponent<Light>();
        if (lt != null) d["light"] = LightD(lt);
        var scripts = new List<object>();
        foreach (var mb in go.GetComponents<MonoBehaviour>())
        {
            if (mb == null) { scripts.Add("MISSING"); continue; }
            var ms = MonoScript.FromMonoBehaviour(mb);
            scripts.Add(D("class", mb.GetType().Name, "enabled", mb.enabled,
                "scriptAsset", ms ? AssetDatabase.GetAssetPath(ms) : null, "fields", SerFields(mb)));
        }
        if (scripts.Count > 0) d["scripts"] = scripts;
        return d;
    }

    // MC_Worker FBX as Unity imports it, instantiated at scale 1 at the origin (measured, then removed).
    static Dictionary<string, object> WorkerInfo()
    {
        const string p = "Assets/3D/MC_Worker/MC_Worker.fbx";
        var asset = AssetDatabase.LoadAssetAtPath<GameObject>(p);
        if (asset == null) return D("found", false, "path", p);
        var imp = AssetImporter.GetAtPath(p) as ModelImporter;
        var inst = (GameObject)UnityEngine.Object.Instantiate(asset);
        inst.hideFlags = HideFlags.HideAndDontSave;
        inst.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
        inst.transform.localScale = Vector3.one;
        Bounds b = default(Bounds);
        bool any = false;
        foreach (var r in inst.GetComponentsInChildren<Renderer>(true))
        {
            if (!any) { b = r.bounds; any = true; } else b.Encapsulate(r.bounds);
        }
        var meshes = new List<object>();
        foreach (var mf in inst.GetComponentsInChildren<MeshFilter>(true))
            if (mf.sharedMesh) meshes.Add(D("name", mf.sharedMesh.name, "path", PathOf(mf.transform), "bounds", mf.sharedMesh.bounds));
        foreach (var sm in inst.GetComponentsInChildren<SkinnedMeshRenderer>(true))
            if (sm.sharedMesh) meshes.Add(D("name", sm.sharedMesh.name, "path", PathOf(sm.transform), "bounds", sm.sharedMesh.bounds, "skinned", true));
        var res = D("found", true, "path", p, "measuredAtScale", 1, "boundsWorld", b,
            "meshes", meshes,
            "globalScale", imp ? imp.globalScale : 0f,
            "useFileScale", imp ? imp.useFileScale : false,
            "animationType", imp ? imp.animationType.ToString() : null,
            "bakeAxisConversion", imp ? imp.bakeAxisConversion : false);
        UnityEngine.Object.DestroyImmediate(inst);
        return res;
    }

    // ================= helpers and JSON =================

    static Dictionary<string, object> D(params object[] kv)
    {
        var d = new Dictionary<string, object>();
        for (int i = 0; i + 1 < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1];
        return d;
    }

    static void J(StringBuilder sb, object o)
    {
        switch (o)
        {
            case null: sb.Append("null"); return;
            case string s: Str(sb, s); return;
            case bool b: sb.Append(b ? "true" : "false"); return;
            case int i: sb.Append(i.ToString(CultureInfo.InvariantCulture)); return;
            case long l: sb.Append(l.ToString(CultureInfo.InvariantCulture)); return;
            case float f: Num(sb, f.ToString("R", CultureInfo.InvariantCulture), float.IsNaN(f) || float.IsInfinity(f)); return;
            case double dd: Num(sb, dd.ToString("R", CultureInfo.InvariantCulture), double.IsNaN(dd) || double.IsInfinity(dd)); return;
            case Vector2 v2: Arr(sb, v2.x, v2.y); return;
            case Vector3 v3: Arr(sb, v3.x, v3.y, v3.z); return;
            case Vector4 v4: Arr(sb, v4.x, v4.y, v4.z, v4.w); return;
            case Quaternion q: Arr(sb, q.x, q.y, q.z, q.w); return;
            case Color c: Arr(sb, c.r, c.g, c.b, c.a); return;
            case Color32 c32: Arr(sb, c32.r, c32.g, c32.b, c32.a); return;
            case Rect r:
                J(sb, D("x", r.x, "y", r.y, "width", r.width, "height", r.height)); return;
            case Bounds bd:
                J(sb, D("center", bd.center, "size", bd.size)); return;
            case Matrix4x4 m:
                sb.Append('[');
                for (int k = 0; k < 16; k++) { if (k > 0) sb.Append(','); sb.Append(m[k].ToString("R", CultureInfo.InvariantCulture)); }
                sb.Append(']'); return;
            case Enum e: Str(sb, e.ToString()); return;
            case Dictionary<string, object> dict:
                sb.Append('{');
                bool first = true;
                foreach (var kv in dict)
                {
                    if (!first) sb.Append(',');
                    first = false;
                    Str(sb, kv.Key); sb.Append(':'); J(sb, kv.Value);
                }
                sb.Append('}'); return;
            case IEnumerable en:
                sb.Append('[');
                bool f2 = true;
                foreach (var x in en) { if (!f2) sb.Append(','); f2 = false; J(sb, x); }
                sb.Append(']'); return;
            default: Str(sb, o.ToString()); return;
        }
    }

    static void Num(StringBuilder sb, string s, bool bad)
    {
        if (bad) sb.Append("null"); else sb.Append(s);
    }

    static void Arr(StringBuilder sb, params float[] v)
    {
        sb.Append('[');
        for (int i = 0; i < v.Length; i++) { if (i > 0) sb.Append(','); sb.Append(v[i].ToString("R", CultureInfo.InvariantCulture)); }
        sb.Append(']');
    }

    static void Str(StringBuilder sb, string s)
    {
        sb.Append('"');
        foreach (char c in s)
        {
            switch (c)
            {
                case '"': sb.Append("\\\""); break;
                case '\\': sb.Append("\\\\"); break;
                case '\n': sb.Append("\\n"); break;
                case '\r': sb.Append("\\r"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4")); else sb.Append(c);
                    break;
            }
        }
        sb.Append('"');
    }
}
