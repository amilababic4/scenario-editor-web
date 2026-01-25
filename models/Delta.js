const { DataTypes } = require("sequelize");
const sequelize = require("../database");

const Delta = sequelize.define("Delta", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    type: { type: DataTypes.STRING, allowNull: false },
    lineId: DataTypes.INTEGER,
    nextLineId: DataTypes.INTEGER,
    content: DataTypes.TEXT,
    oldName: DataTypes.STRING,
    newName: DataTypes.STRING,
    timestamp: { type: DataTypes.INTEGER, allowNull: false }
});

module.exports = Delta;
