// Javított createMyCustomEvent és updateMyCustomEvent függvények

exports.createMyCustomEvent = async (req, res, next) => {
    const facilityIds = getManagerFacilityIds(req);
    
    if (facilityIds.length === 0) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága egyedi események létrehozásához.' });
    }

    // JAVÍTVA: Helyes változónevek a destructuring-ban
    const { facility_id, title, resource_ids, start_time_local, end_time_local, description, all_day, is_public, type, background_color, text_color } = req.body;
    
    if (!facilityIds.includes(parseInt(facility_id))) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        
        const [result] = await connection.execute(
            `INSERT INTO custom_events (facility_id, title, start_time, end_time, description, all_day, is_public, type, background_color, text_color, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [facility_id, title, start_time_local, end_time_local, description || '', all_day || false, is_public || false, type || 'custom', background_color || '#3788d8', text_color || '#ffffff', req.user.id]
        );
        
        res.json({ success: true, message: 'Egyedi esemény sikeresen létrehozva.', id: result.insertId });
    } catch (error) {
        logger.error('Hiba az egyedi esemény létrehozásakor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt az esemény létrehozásakor.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.updateMyCustomEvent = async (req, res, next) => {
    const facilityIds = getManagerFacilityIds(req);
    
    if (facilityIds.length === 0) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága egyedi események szerkesztéséhez.' });
    }

    const eventId = req.params.id;
    // JAVÍTVA: Helyes változónevek a destructuring-ban
    const { facility_id, title, resource_ids, start_time_local, end_time_local, description, all_day, is_public, type, background_color, text_color } = req.body;
    
    if (!facilityIds.includes(parseInt(facility_id))) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        
        // Ellenőrizzük, hogy az esemény létezik és a manager jogosult hozzá
        const [existing] = await connection.execute(
            `SELECT id FROM custom_events WHERE id = ? AND facility_id IN (${facilityIds.map(() => '?').join(',')})`,
            [eventId, ...facilityIds]
        );
        
        if (existing.length === 0) {
            return res.status(404).json({ success: false, message: 'Az esemény nem található vagy nincs jogosultsága hozzá.' });
        }
        
        await connection.execute(
            `UPDATE custom_events SET facility_id = ?, title = ?, start_time = ?, end_time = ?, description = ?, all_day = ?, is_public = ?, type = ?, background_color = ?, text_color = ?
             WHERE id = ?`,
            [facility_id, title, start_time_local, end_time_local, description || '', all_day || false, is_public || false, type || 'custom', background_color || '#3788d8', text_color || '#ffffff', eventId]
        );
        
        res.json({ success: true, message: 'Egyedi esemény sikeresen frissítve.' });
    } catch (error) {
        logger.error('Hiba az egyedi esemény frissítésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt az esemény frissítésekor.' });
    } finally {
        if (connection) connection.release();
    }
};
