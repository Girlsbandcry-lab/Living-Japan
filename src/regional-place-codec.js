/** Expand one district. Templates contain the original fields shared by rows in this district. */
export function decodePlaceRows(table) {
  if (!table.columns) return table.rows;
  if (table.encoding !== 'district-templates-v1') return table.rows.map(row =>
    Object.fromEntries(table.columns.flatMap((key,index)=> row[index]==null?[]:[[key,row[index]]])));
  const {defaults,classes,relations,coordinateTypes,brands,origin} = table;
  const coordinate = (value,axis) => Number.isInteger(value) ? (value+origin[axis])/1e8 : value;
  return table.rows.map(([id,name,type,parents,point,originalName,brand,extra])=>{
    const row = {...defaults,id,name,...classes[type],...relations[parents]};
    if (point === null) row.coordinates=null;
    else if (point !== false) {
      const [longitude,latitude,metadata]=point;
      row.coordinates={...coordinateTypes[metadata],longitude:coordinate(longitude,0),latitude:coordinate(latitude,1)};
    }
    if (originalName!=null) row.originalName=originalName;
    if (brand!=null) Object.assign(row,brands[brand]);
    return Object.assign(row,extra);
  });
}
