## Please note
The current version of the tool is heavily viebecoded from the original [Text2MindMap.com](https://tobloef.com/text2mindmap/), which I didn't personally write. 

# Text2MindMap

# Text2MindMap

Text2MindMap turns an indented outline into an interactive mind map. Edit the outline on the left and the map updates as you type.

[Open the live website](https://steak1001.github.io/text2mindmap/)

![Text2MindMap showing an editable outline and a mind map](assets/readme-screenshot.png)

An online tool for making mindmaps by writing indented lists.
I love the Original Programm and thought I (claude) could upgrade and add some features 
67

maybe there are some shortcuts but idk honestly 

will be better in future updates
hopefully

I am driving the sccisors against the wall

## Write a mind map

Use **Tab** to indent a line and **Shift+Tab** to outdent it. Indentation defines the parent and child relationships:

```text
Project Plan
	Research
		Interview users
	Design
		Create prototype
	Launch
		Website
		Collect feedback
```

Label a connection by putting its text in parentheses at the beginning of a child line:

```text
Water
	(causes) Erosion
```

The child node is `Erosion`; `causes` labels the connection from `Water`.

## Map controls

- Drag a node to move its branch; drag empty space to pan.
- Scroll over the map to zoom. Use **Mind Map > Fit to screen** to frame the full map.
- Use the **Tidy up** button at the bottom right of the map to request a complete radial re-layout.
- Double-click a branch node to collapse or expand it.
- Copy or export the full map from the top bar and the File menu. SVG exports are vector based.
- Use the share icon in the top bar to copy a link containing the outline in its URL hash.
- Choose radial or left-to-right layout and configure motion in **Mind Map > Preferences**.

Documents, layout positions, and collapsed branches are stored in this browser. Recent documents are kept separately by document ID, including documents with the same title.

## Keyboard shortcuts

Open **Edit > Keyboard shortcuts** to see the current list. New uses **Ctrl+Alt+N** because browsers reserve **Ctrl+N** for a new window.

## Development

The project is static HTML, CSS, and JavaScript. No build step is required. Run the parser and document tests with:

```sh
npm test
```
