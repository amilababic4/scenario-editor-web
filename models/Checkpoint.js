const { DataTypes } = require("sequelize");
const sequelize = require("../database");

const Checkpoint = sequelize.define("Checkpoint", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    timestamp: { type: DataTypes.INTEGER, allowNull: false }
});

module.exports = Checkpoint;
