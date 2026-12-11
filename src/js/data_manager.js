import Papa from 'papaparse';

/**
 * Download and parse a CSV file, then call `callback` with the parsed result, or
 * `errorCallback` with an `Error` if the file can't be downloaded.
 */
const loadFile = (file_url, callback, errorCallback) => {
  return Papa.parse(file_url, {
    download: true,
    complete: callback,
    error: (error) => errorCallback?.(error),
  });
};

export default {
  loadFile,
};
