import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';

export interface Note {
  id: string; // file path relative to notes directory
  title: string;
  content: string;
  path: string; // full path
  folder: string; // parent folder path
  created_at: string;
  updated_at: string;
}

export interface Folder {
  id: string; // folder path relative to notes directory
  name: string;
  path: string; // full path
  parent: string | null; // parent folder path
  children: Folder[];
  notes: Note[];
}

// Get the notes directory path (in user data)
function getNotesDirectory(): string {
  const userDataPath = app.getPath('userData');
  const notesPath = path.join(userDataPath, 'notes');

  // Create notes directory if it doesn't exist
  if (!fs.existsSync(notesPath)) {
    fs.mkdirSync(notesPath, { recursive: true });
  }

  return notesPath;
}

// Convert file path to note ID (relative path)
function pathToId(fullPath: string): string {
  const notesDir = getNotesDirectory();
  return path.relative(notesDir, fullPath).replace(/\\/g, '/');
}

// Convert note ID to full path
function idToPath(id: string): string {
  const notesDir = getNotesDirectory();
  return path.join(notesDir, id.replace(/\//g, path.sep));
}

// Get file stats
function getFileStats(filePath: string): { created_at: string; updated_at: string } {
  const stats = fs.statSync(filePath);
  return {
    created_at: stats.birthtime.toISOString(),
    updated_at: stats.mtime.toISOString()
  };
}

// Extract title from markdown content (first h1 or filename)
function extractTitle(content: string, filename: string): string {
  const h1Match = content.match(/^#\s+(.+)$/m);
  if (h1Match) {
    return h1Match[1].trim();
  }

  // Use filename without extension as fallback
  return path.basename(filename, '.txt');
}

// Get all folders recursively
export function getFolderTree(): Folder {
  const notesDir = getNotesDirectory();

  function buildFolderTree(currentPath: string, parentPath: string | null): Folder {
    const relativePath = pathToId(currentPath);
    const folderName = path.basename(currentPath);

    const folder: Folder = {
      id: relativePath || '/',
      name: folderName || 'Root',
      path: currentPath,
      parent: parentPath,
      children: [],
      notes: []
    };

    // Read directory contents
    const items = fs.readdirSync(currentPath);

    for (const item of items) {
      const itemPath = path.join(currentPath, item);
      const stats = fs.statSync(itemPath);

      if (stats.isDirectory()) {
        // Skip the images folder - it's for internal storage only
        if (item === 'images') {
          continue;
        }
        // Recursively build child folders
        folder.children.push(buildFolderTree(itemPath, relativePath));
      } else if (item.endsWith('.txt')) {
        // Add note
        const content = fs.readFileSync(itemPath, 'utf-8');
        const fileStats = getFileStats(itemPath);
        const noteId = pathToId(itemPath);

        folder.notes.push({
          id: noteId,
          title: extractTitle(content, item),
          content,
          path: itemPath,
          folder: relativePath,
          ...fileStats
        });
      }
    }

    return folder;
  }

  return buildFolderTree(notesDir, null);
}

// Get all notes (flat list)
export function getAllNotes(): Note[] {
  const notes: Note[] = [];

  function collectNotes(folder: Folder) {
    notes.push(...folder.notes);
    folder.children.forEach(collectNotes);
  }

  const tree = getFolderTree();
  collectNotes(tree);

  return notes;
}

// Get note by ID
export function getNoteById(id: string): Note | null {
  const fullPath = idToPath(id);

  if (!fs.existsSync(fullPath)) {
    return null;
  }

  const content = fs.readFileSync(fullPath, 'utf-8');
  const stats = getFileStats(fullPath);
  const folder = path.dirname(pathToId(fullPath));

  return {
    id,
    title: extractTitle(content, path.basename(fullPath)),
    content,
    path: fullPath,
    folder,
    ...stats
  };
}

// Create a new note
export function createNote(folderPath: string, title: string, content: string = ''): Note {
  const notesDir = getNotesDirectory();
  const folderFullPath = folderPath === '/' ? notesDir : path.join(notesDir, folderPath);

  // Ensure folder exists
  if (!fs.existsSync(folderFullPath)) {
    fs.mkdirSync(folderFullPath, { recursive: true });
  }

  // Generate filename from title
  const filename = `${title.replace(/[^a-z0-9]/gi, '-').toLowerCase()}.txt`;
  const fullPath = path.join(folderFullPath, filename);

  // Check if file already exists
  if (fs.existsSync(fullPath)) {
    throw new Error('A note with this name already exists in this folder');
  }

  // Add title as h1 if content doesn't start with one
  let finalContent = content;
  if (content && !content.match(/^#\s+/)) {
    finalContent = `# ${title}\n\n${content}`;
  } else if (!content) {
    finalContent = `# ${title}\n\n`;
  }

  // Create file
  fs.writeFileSync(fullPath, finalContent, 'utf-8');

  const id = pathToId(fullPath);
  const stats = getFileStats(fullPath);

  return {
    id,
    title,
    content: finalContent,
    path: fullPath,
    folder: folderPath,
    ...stats
  };
}

// Update note
export function updateNote(id: string, content: string): Note {
  const fullPath = idToPath(id);

  if (!fs.existsSync(fullPath)) {
    throw new Error('Note not found');
  }

  fs.writeFileSync(fullPath, content, 'utf-8');

  const stats = getFileStats(fullPath);
  const folder = path.dirname(pathToId(fullPath));

  return {
    id,
    title: extractTitle(content, path.basename(fullPath)),
    content,
    path: fullPath,
    folder,
    ...stats
  };
}

// Delete note
export function deleteNote(id: string): void {
  const fullPath = idToPath(id);

  if (!fs.existsSync(fullPath)) {
    throw new Error('Note not found');
  }

  fs.unlinkSync(fullPath);
}

// Create folder
export function createFolder(parentPath: string, name: string): Folder {
  const notesDir = getNotesDirectory();
  const parentFullPath = parentPath === '/' ? notesDir : path.join(notesDir, parentPath);
  const folderFullPath = path.join(parentFullPath, name);

  // Check if folder already exists
  if (fs.existsSync(folderFullPath)) {
    throw new Error('A folder with this name already exists');
  }

  fs.mkdirSync(folderFullPath, { recursive: true });

  const id = pathToId(folderFullPath);

  return {
    id,
    name,
    path: folderFullPath,
    parent: parentPath,
    children: [],
    notes: []
  };
}

// Delete folder (and all contents)
export function deleteFolder(id: string): void {
  const fullPath = idToPath(id);

  if (!fs.existsSync(fullPath)) {
    throw new Error('Folder not found');
  }

  // Recursively delete folder and contents
  fs.rmSync(fullPath, { recursive: true, force: true });
}

// Rename note
export function renameNote(id: string, newTitle: string): Note {
  const oldPath = idToPath(id);

  if (!fs.existsSync(oldPath)) {
    throw new Error('Note not found');
  }

  const folder = path.dirname(oldPath);
  const newFilename = `${newTitle.replace(/[^a-z0-9]/gi, '-').toLowerCase()}.txt`;
  const newPath = path.join(folder, newFilename);

  // Check if new path already exists
  if (fs.existsSync(newPath) && newPath !== oldPath) {
    throw new Error('A note with this name already exists in this folder');
  }

  // Read content and update title in markdown
  let content = fs.readFileSync(oldPath, 'utf-8');
  content = content.replace(/^#\s+.+$/m, `# ${newTitle}`);

  // Rename file
  fs.renameSync(oldPath, newPath);

  // Write updated content
  fs.writeFileSync(newPath, content, 'utf-8');

  const newId = pathToId(newPath);
  const stats = getFileStats(newPath);
  const folderPath = path.dirname(pathToId(newPath));

  return {
    id: newId,
    title: newTitle,
    content,
    path: newPath,
    folder: folderPath,
    ...stats
  };
}

// Move note to different folder
export function moveNote(id: string, newFolderPath: string): Note {
  const oldPath = idToPath(id);

  if (!fs.existsSync(oldPath)) {
    throw new Error('Note not found');
  }

  const notesDir = getNotesDirectory();
  const newFolderFullPath = newFolderPath === '/' ? notesDir : path.join(notesDir, newFolderPath);

  // Ensure destination folder exists
  if (!fs.existsSync(newFolderFullPath)) {
    fs.mkdirSync(newFolderFullPath, { recursive: true });
  }

  const filename = path.basename(oldPath);
  const newPath = path.join(newFolderFullPath, filename);

  // Check if file already exists at destination
  if (fs.existsSync(newPath)) {
    throw new Error('A note with this name already exists in the destination folder');
  }

  // Move file
  fs.renameSync(oldPath, newPath);

  const content = fs.readFileSync(newPath, 'utf-8');
  const newId = pathToId(newPath);
  const stats = getFileStats(newPath);

  return {
    id: newId,
    title: extractTitle(content, filename),
    content,
    path: newPath,
    folder: newFolderPath,
    ...stats
  };
}

// Rename folder
export function renameFolder(id: string, newName: string): Folder {
  const oldPath = idToPath(id);

  if (!fs.existsSync(oldPath)) {
    throw new Error('Folder not found');
  }

  const parentFolder = path.dirname(oldPath);
  const newPath = path.join(parentFolder, newName);

  // Check if new path already exists
  if (fs.existsSync(newPath) && newPath !== oldPath) {
    throw new Error('A folder with this name already exists');
  }

  // Rename folder
  fs.renameSync(oldPath, newPath);

  const newId = pathToId(newPath);
  const parentPath = parentFolder === getNotesDirectory() ? null : pathToId(parentFolder);

  return {
    id: newId,
    name: newName,
    path: newPath,
    parent: parentPath,
    children: [],
    notes: []
  };
}

// Get images directory path
function getImagesDirectory(): string {
  const notesPath = getNotesDirectory();
  const imagesPath = path.join(notesPath, 'images');

  // Create images directory if it doesn't exist
  if (!fs.existsSync(imagesPath)) {
    fs.mkdirSync(imagesPath, { recursive: true });
  }

  return imagesPath;
}

// Save image from base64 data
export function saveImage(base64Data: string, extension: string = 'png'): { filename: string; relativePath: string } {
  const imagesDir = getImagesDirectory();

  // Generate unique filename with timestamp and UUID
  const timestamp = new Date().getTime();
  const uuid = randomUUID();
  const filename = `image-${timestamp}-${uuid}.${extension}`;
  const fullPath = path.join(imagesDir, filename);

  // Remove data URL prefix if present (e.g., "data:image/png;base64,")
  const base64WithoutPrefix = base64Data.replace(/^data:image\/\w+;base64,/, '');

  // Convert base64 to buffer and write to file
  const buffer = Buffer.from(base64WithoutPrefix, 'base64');
  fs.writeFileSync(fullPath, buffer);

  // Return filename and relative path for markdown
  return {
    filename,
    relativePath: `images/${filename}`
  };
}

// Get image file by filename
export function getImage(filename: string): { buffer: Buffer; mimeType: string } {
  // Security: prevent path traversal
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    throw new Error('Invalid filename');
  }

  const imagesDir = getImagesDirectory();
  const fullPath = path.join(imagesDir, filename);

  // Check if file exists
  if (!fs.existsSync(fullPath)) {
    throw new Error('Image not found');
  }

  // Read file
  const buffer = fs.readFileSync(fullPath);

  // Determine MIME type from extension
  const ext = path.extname(filename).toLowerCase();
  const mimeTypes: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml'
  };
  const mimeType = mimeTypes[ext] || 'application/octet-stream';

  return { buffer, mimeType };
}
